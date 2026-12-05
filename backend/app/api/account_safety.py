from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
import uuid

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel, StringConstraints
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, func, select

from app.config import SUPPORT_ADMIN_USER_IDS
from app.core.exceptions import AppException, RateLimitException
from app.core.pagination import Page, page_params, paginate
from app.core.rate_limit import limit_parental, limit_problem_report
from app.core.security import get_current_user, hash_password, verify_password
from app.db.postgres import get_session
from app.models.account_safety import ParentalControl, ProblemReport, SupportNotification, UserBlock
from app.models.user import User

router = APIRouter(tags=["Account safety"])
CurrentUser = Annotated[User, Depends(get_current_user)]
Database = Annotated[Session, Depends(get_session)]
PIN = Annotated[str, StringConstraints(pattern=r"^[0-9]{6,12}$")]


class BlockedAccount(BaseModel):
    id: uuid.UUID
    username: str


class BlockRequest(BaseModel):
    username: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]


class ParentalStatus(BaseModel):
    enabled: bool = False
    restrict_community: bool = False
    restrict_generation: bool = False


class ParentalUpdate(ParentalStatus):
    enabled: bool
    current_pin: PIN | None = None
    new_pin: PIN | None = None
    password: Annotated[str, StringConstraints(max_length=1024)] | None = None


class ReportInput(BaseModel):
    subject: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=120)]
    description: Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=3000)]


class ReportRead(ReportInput):
    id: uuid.UUID
    created_at: datetime
    resolved: bool


class SupportReport(ReportRead):
    user_id: uuid.UUID


class ReportStatus(BaseModel):
    resolved: bool


class SupportAccess(BaseModel):
    can_review: bool


class SupportNotificationRead(BaseModel):
    report_id: uuid.UUID
    subject: str
    read: bool


class SupportNotificationsRead(BaseModel):
    unread_count: int
    items: list[SupportNotificationRead]


NotificationKind = Literal["submitted", "resolved"]


class ReportNotificationRead(SupportNotificationRead):
    kind: NotificationKind


class ReportNotificationsRead(BaseModel):
    unread_count: int
    items: list[ReportNotificationRead]


@router.get("/blocks", response_model=list[BlockedAccount])
def list_blocks(session: Database, viewer: CurrentUser):
    return session.exec(
        select(User).join(UserBlock, UserBlock.blocked_id == User.id)
        .where(UserBlock.blocker_id == viewer.id).order_by(User.username, User.id)
    ).all()


@router.post("/blocks", response_model=BlockedAccount, status_code=201)
def block_user(data: BlockRequest, session: Database, viewer: CurrentUser):
    target = session.exec(select(User).where(User.username == data.username)).first()
    if not target:
        raise AppException(404, "ACCOUNT_NOT_FOUND", "No se encontró ese nombre de usuario.")
    if viewer.id == target.id:
        raise AppException(400, "CANNOT_BLOCK_SELF", "No puedes bloquear tu propia cuenta.")
    if not session.get(UserBlock, (viewer.id, target.id)):
        session.add(UserBlock(blocker_id=viewer.id, blocked_id=target.id))
        try:
            session.commit()
        except IntegrityError:
            session.rollback()
            if not session.get(UserBlock, (viewer.id, target.id)):
                raise
    return target


@router.delete("/blocks/{account_id}", status_code=204)
def unblock_user(account_id: uuid.UUID, session: Database, viewer: CurrentUser):
    block = session.get(UserBlock, (viewer.id, account_id))
    if block:
        session.delete(block)
        session.commit()
    return Response(status_code=204)


def parental_status(control: ParentalControl | None) -> ParentalStatus:
    if control is None:
        return ParentalStatus()
    return ParentalStatus(enabled=True, restrict_community=control.restrict_community, restrict_generation=control.restrict_generation)


@router.get("/parental", response_model=ParentalStatus)
def get_parental(session: Database, viewer: CurrentUser):
    return parental_status(session.get(ParentalControl, viewer.id))


@router.put("/parental", response_model=ParentalStatus, dependencies=[Depends(limit_parental)])
def update_parental(data: ParentalUpdate, session: Database, viewer: CurrentUser):
    # Lock the account even before its parental-control row exists.
    session.exec(select(User.id).where(User.id == viewer.id).with_for_update()).one()
    control = session.get(ParentalControl, viewer.id)
    if control:
        now = datetime.now(timezone.utc)
        locked_until = control.locked_until
        if locked_until:
            remaining = (locked_until - now).total_seconds()
            if remaining > 0:
                raise RateLimitException("Demasiados intentos de PIN. Inténtalo más tarde.", retry_after=int(remaining) + 1)
            control.failed_attempts = 0
            control.locked_until = None
        if not data.current_pin or not verify_password(data.current_pin, control.pin_hash):
            control.failed_attempts += 1
            if control.failed_attempts >= 5:
                control.locked_until = now + timedelta(minutes=15)
            session.add(control)
            session.commit()
            raise AppException(400, "INVALID_PARENTAL_PIN", "El PIN de control parental es incorrecto.")
        control.failed_attempts = 0
        control.locked_until = None
        if data.enabled and data.new_pin:
            control.pin_hash = hash_password(data.new_pin)
    elif not data.enabled:
        return parental_status(None)
    else:
        if not data.password or not verify_password(data.password, viewer.password_hash):
            raise AppException(400, "INVALID_ACCOUNT_PASSWORD", "La contraseña de la cuenta es incorrecta.")
        if not data.new_pin:
            raise AppException(422, "PARENTAL_PIN_REQUIRED", "Ingresa un PIN nuevo de 6 a 12 dígitos.")
        control = ParentalControl(
            user_id=viewer.id, pin_hash=hash_password(data.new_pin),
            restrict_community=data.restrict_community, restrict_generation=data.restrict_generation,
        )

    if not data.enabled:
        session.delete(control)
        session.commit()
        return parental_status(None)
    if not data.restrict_community and not data.restrict_generation:
        raise AppException(422, "PARENTAL_RESTRICTION_REQUIRED", "Activa al menos una restricción.")
    control.restrict_community = data.restrict_community
    control.restrict_generation = data.restrict_generation
    session.add(control)
    session.commit()
    return parental_status(control)


@router.get("/reports", response_model=list[ReportRead])
def my_reports(session: Database, viewer: CurrentUser, page: Page = Depends(page_params)):
    statement = select(ProblemReport).where(ProblemReport.user_id == viewer.id)
    return session.exec(paginate(statement.order_by(ProblemReport.created_at.desc(), ProblemReport.id), page)).all()


@router.post("/reports", response_model=ReportRead, status_code=201, dependencies=[Depends(limit_problem_report)])
def submit_report(data: ReportInput, session: Database, viewer: CurrentUser):
    report = ProblemReport(user_id=viewer.id, **data.model_dump())
    session.add(report)
    if SUPPORT_ADMIN_USER_IDS:
        session.flush()
        recipients = session.exec(select(User.id).where(col(User.id).in_(SUPPORT_ADMIN_USER_IDS))).all()
        session.add_all([
            SupportNotification(recipient_id=recipient_id, report_id=report.id)
            for recipient_id in recipients
        ])
    session.commit()
    session.refresh(report)
    return report


@router.get("/reports/{report_id}", response_model=ReportRead)
def my_report(report_id: uuid.UUID, session: Database, viewer: CurrentUser):
    report = session.get(ProblemReport, report_id)
    if not report or report.user_id != viewer.id:
        raise AppException(404, "REPORT_NOT_FOUND", "Reporte no encontrado.")
    return report


@router.get("/support/access", response_model=SupportAccess)
def support_access(viewer: CurrentUser):
    return SupportAccess(can_review=viewer.id in SUPPORT_ADMIN_USER_IDS)


def require_support(viewer: CurrentUser) -> None:
    if viewer.id not in SUPPORT_ADMIN_USER_IDS:
        raise AppException(403, "SUPPORT_ACCESS_REQUIRED", "Esta bandeja es exclusiva del equipo de soporte.")


@router.get("/support/notifications", response_model=SupportNotificationsRead)
def support_notifications(session: Database, viewer: CurrentUser):
    require_support(viewer)
    return list_report_notifications(session, viewer, submitted_only=True)


@router.get("/notifications", response_model=ReportNotificationsRead)
def report_notifications(session: Database, viewer: CurrentUser):
    return list_report_notifications(session, viewer)


def list_report_notifications(session: Session, viewer: User, submitted_only: bool = False) -> ReportNotificationsRead:
    filters = [SupportNotification.recipient_id == viewer.id]
    if submitted_only:
        filters.append(SupportNotification.kind == "submitted")
    elif viewer.id not in SUPPORT_ADMIN_USER_IDS:
        filters.append(SupportNotification.kind == "resolved")
    unread = col(SupportNotification.read_at).is_(None)
    count = session.exec(select(func.count()).select_from(SupportNotification).where(*filters, unread)).one()
    rows = session.exec(
        select(SupportNotification, ProblemReport.subject)
        .join(ProblemReport, ProblemReport.id == SupportNotification.report_id)
        .where(*filters)
        .order_by(unread.desc(), SupportNotification.created_at.desc(), ProblemReport.id.desc(), SupportNotification.kind)
        .limit(20)
    ).all()
    return ReportNotificationsRead(
        unread_count=count,
        items=[ReportNotificationRead(
            report_id=item.report_id, subject=subject, read=item.read_at is not None, kind=item.kind,
        ) for item, subject in rows],
    )


@router.put("/support/notifications/{report_id}/read", status_code=204)
def mark_support_notification_read(report_id: uuid.UUID, session: Database, viewer: CurrentUser):
    return mark_report_notification_read(report_id, "submitted", session, viewer)


@router.put("/notifications/{report_id}/{kind}/read", status_code=204)
def mark_report_notification_read(report_id: uuid.UUID, kind: NotificationKind, session: Database, viewer: CurrentUser):
    if kind == "submitted":
        require_support(viewer)
    notification = session.get(SupportNotification, (viewer.id, report_id, kind))
    if notification is None:
        raise AppException(404, "NOTIFICATION_NOT_FOUND", "Notificación no encontrada.")
    if notification.read_at is None:
        notification.read_at = datetime.now(timezone.utc)
        session.commit()
    return Response(status_code=204)


@router.get("/support/reports", response_model=list[SupportReport], dependencies=[Depends(require_support)])
def support_reports(session: Database, page: Page = Depends(page_params), resolved: bool | None = Query(None)):
    statement = select(ProblemReport)
    if resolved is not None:
        statement = statement.where(ProblemReport.resolved == resolved)
    return session.exec(paginate(statement.order_by(ProblemReport.created_at.desc(), ProblemReport.id), page)).all()


@router.get("/support/reports/{report_id}", response_model=SupportReport, dependencies=[Depends(require_support)])
def support_report(report_id: uuid.UUID, session: Database):
    report = session.get(ProblemReport, report_id)
    if not report:
        raise AppException(404, "REPORT_NOT_FOUND", "Reporte no encontrado.")
    return report


@router.patch("/support/reports/{report_id}", response_model=SupportReport, dependencies=[Depends(require_support)])
def update_report(report_id: uuid.UUID, data: ReportStatus, session: Database):
    report = session.exec(select(ProblemReport).where(ProblemReport.id == report_id).with_for_update()).first()
    if not report:
        raise AppException(404, "REPORT_NOT_FOUND", "Reporte no encontrado.")
    if data.resolved and not report.resolved:
        notification = session.get(SupportNotification, (report.user_id, report.id, "resolved"))
        if notification is None:
            notification = SupportNotification(recipient_id=report.user_id, report_id=report.id, kind="resolved")
        else:
            notification.read_at = None
            notification.created_at = datetime.now(timezone.utc)
        session.add(notification)
    report.resolved = data.resolved
    session.add(report)
    session.commit()
    session.refresh(report)
    return report
