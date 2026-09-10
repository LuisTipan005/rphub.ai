import type { components, operations } from "./api";

export type LoginRequest = components["schemas"]["LoginRequest"];
export type RegisterRequest = components["schemas"]["UserCreate"];
export type TokenResponse = operations["login_api_auth_login_post"]["responses"]["200"]["content"]["application/json"];
