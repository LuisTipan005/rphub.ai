[⬅️ Volver al Índice Principal](../README.md)

# 02. Arquitectura del Sistema

Detalle de los componentes que integran el ecosistema de **RPHub.ai**.

## Stack Tecnológico

* **Backend:** FastAPI (Python)
* **Contenedores:** Docker & Docker Compose
* **Base de Datos / Estado:** Redis / PostgreSQL
* **Modelos:** Integración con proveedores LLM (OpenRouter / APIs compatibles)

## Flujo de Datos

```mermaid
sequenceDiagram
    participant U as Usuario
    participant API as Backend API
    participant LLM as Modelo de Lenguaje

    U->>API: Envía mensaje / acción de rol
    API->>API: Inyecta historial y prompt del personaje
    API->>LLM: Solicitud de inferencia
    LLM-->>API: Respuesta generada
    API-->>U: Stream de texto / evento
```

> [!NOTE]
> Las variables de entorno de cada servicio deben documentarse en la guía de despliegue.
