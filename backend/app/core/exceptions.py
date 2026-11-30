class AppException(Exception):
    def __init__(self, status_code: int, code: str, message: str):
        self.status_code = status_code
        self.code = code
        self.message = message

class InvalidCredentialsException(AppException):
    def __init__(self):
        super().__init__(401, "INVALID_CREDENTIALS", "Email o contraseña incorrectos.")

class TokenExpiredException(AppException):
    def __init__(self):
        super().__init__(401, "TOKEN_EXPIRED", "El token ha expirado.")

class InvalidRefreshTokenException(AppException):
    def __init__(self):
        super().__init__(401, "INVALID_REFRESH_TOKEN", "Refresh token inválido o revocado.")

class ForbiddenException(AppException):
    def __init__(self):
        super().__init__(403, "FORBIDDEN", "No tienes permiso para esta acción.")

class UserNotFoundException(AppException):
    def __init__(self):
        super().__init__(404, "USER_NOT_FOUND", "Usuario no encontrado.")

class CharacterNotFoundException(AppException):
    def __init__(self):
        super().__init__(404, "CHARACTER_NOT_FOUND", "Personaje no encontrado.")

class ChatNotFoundException(AppException):
    def __init__(self):
        super().__init__(404, "CHAT_NOT_FOUND", "Chat no encontrado.")

class PersonaNotFoundException(AppException):
    def __init__(self):
        super().__init__(404, "PERSONA_NOT_FOUND", "Persona no encontrada.")

class LorebookNotFoundException(AppException):
    def __init__(self):
        super().__init__(404, "LOREBOOK_NOT_FOUND", "Lorebook no encontrado.")

class MessageNotFoundException(AppException):
    def __init__(self):
        super().__init__(404, "MESSAGE_NOT_FOUND", "Mensaje no encontrado.")

class CannotDeleteInitialMessageException(AppException):
    def __init__(self):
        super().__init__(400, "CANNOT_DELETE_INITIAL_MESSAGE", "No se puede eliminar el mensaje inicial.")

class LLMTimeoutException(AppException):
    def __init__(self):
        super().__init__(504, "LLM_TIMEOUT", "El modelo tardó demasiado en responder.")

class LLMProviderException(AppException):
    def __init__(self):
        super().__init__(502, "LLM_PROVIDER_ERROR", "Error del proveedor de IA.")

class RateLimitException(AppException):
    def __init__(self, message: str, retry_after: int):
        super().__init__(429, "RATE_LIMITED", message)
        self.retry_after = retry_after  # segundos; se envía en la cabecera Retry-After

class NoConversationHistoryException(AppException):
    def __init__(self):
        super().__init__(400, "NO_CONVERSATION_HISTORY", "Necesitas tener al menos una conversación con este personaje.")
