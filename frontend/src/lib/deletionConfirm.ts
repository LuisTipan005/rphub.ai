import { client } from "./api/client";
import type { components } from "../types/api";

type CharacterDeletionImpact = components["schemas"]["CharacterDeletionImpact"];
type PersonaDeletionImpact = components["schemas"]["PersonaDeletionImpact"];

const plural = (n: number, singular: string, pluralForm: string) => `${n} ${n === 1 ? singular : pluralForm}`;

function buildMessage(question: string, consequences: string[]): string {
  const lines = [question];
  if (consequences.length > 0) {
    lines.push("", "También se borrarán:", ...consequences.map((c) => `• ${c}`));
  }
  lines.push("", "Esta acción no se puede deshacer.");
  return lines.join("\n");
}

export function characterDeletionMessage(name: string, impact: CharacterDeletionImpact): string {
  const consequences: string[] = [];
  if (impact.own_chats > 0) consequences.push(plural(impact.own_chats, "chat tuyo", "chats tuyos"));
  if (impact.other_users_chats > 0) {
    consequences.push(
      `${plural(impact.other_users_chats, "chat de otro usuario", "chats de otros usuarios")} con este personaje`,
    );
  }
  if (impact.posts > 0) consequences.push(plural(impact.posts, "post del feed", "posts del feed"));
  return buildMessage(`¿Eliminar a «${name}» permanentemente?`, consequences);
}

export function personaDeletionMessage(name: string, impact: PersonaDeletionImpact): string {
  const consequences = impact.chats > 0 ? [plural(impact.chats, "chat con esta persona", "chats con esta persona")] : [];
  return buildMessage(`¿Eliminar la persona «${name}»?`, consequences);
}

/**
 * Pregunta antes de borrar, contando lo que se borrará en cascada.
 * Si no se puede consultar el impacto, avisa igualmente de que se borran los chats.
 */
export async function confirmCharacterDeletion(id: string, name: string): Promise<boolean> {
  try {
    const { data } = await client.get<CharacterDeletionImpact>(`/characters/${id}/deletion-impact`);
    return window.confirm(characterDeletionMessage(name, data));
  } catch {
    return window.confirm(
      `¿Eliminar a «${name}» permanentemente?\n\nSe borrarán también todos sus chats, incluidos los de otros usuarios, y sus posts.\n\nEsta acción no se puede deshacer.`,
    );
  }
}

export async function confirmPersonaDeletion(id: string, name: string): Promise<boolean> {
  try {
    const { data } = await client.get<PersonaDeletionImpact>(`/personas/${id}/deletion-impact`);
    return window.confirm(personaDeletionMessage(name, data));
  } catch {
    return window.confirm(
      `¿Eliminar la persona «${name}»?\n\nSe borrarán también todos sus chats.\n\nEsta acción no se puede deshacer.`,
    );
  }
}

type ScenarioDeletionImpact = components["schemas"]["ScenarioDeletionImpact"];

export function scenarioDeletionMessage(name: string, impact: ScenarioDeletionImpact): string {
  const consequences: string[] = [];
  if (impact.own_runs > 0) consequences.push(plural(impact.own_runs, "partida tuya", "partidas tuyas"));
  if (impact.other_users_runs > 0) {
    consequences.push(plural(impact.other_users_runs, "partida de otro usuario", "partidas de otros usuarios"));
  }
  return buildMessage(`¿Eliminar la misión «${name}»?`, consequences);
}

export async function confirmScenarioDeletion(id: string, name: string): Promise<boolean> {
  try {
    const { data } = await client.get<ScenarioDeletionImpact>(`/scenarios/${id}/deletion-impact`);
    return window.confirm(scenarioDeletionMessage(name, data));
  } catch {
    return window.confirm(
      `¿Eliminar la misión «${name}»?\n\nSe borrarán también todas sus partidas, incluidas las de otros usuarios.\n\nEsta acción no se puede deshacer.`,
    );
  }
}
