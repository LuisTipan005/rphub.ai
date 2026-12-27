import type { components } from './api';

export interface PersonaRead {
  actions?: components["schemas"]["PersonaRead"]["actions"];
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  avatar_url: string | null;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface PersonaCreate {
  name: string;
  description?: string;
  avatar_url?: string;
  is_default?: boolean;
}

export interface PersonaUpdate {
  name?: string;
  description?: string;
  avatar_url?: string;
  is_default?: boolean;
}
