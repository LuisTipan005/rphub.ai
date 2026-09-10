# 🎭 RPHub.ai — Documentation Hub

[![Documentation](https://img.shields.io/badge/Docs-Obsidian-purple?logo=obsidian)](https://obsidian.md)
[![Markdown](https://img.shields.io/badge/Format-GFM-blue?logo=markdown)](https://github.com/github/markup)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> Plataforma centralizada de documentación técnica, diseño de arquitectura y especificaciones para **RPHub.ai**.

---

## 📌 Tabla de Contenidos

| Sección | Descripción | Enlace directo |
| :--- | :--- | :--- |
| **01. Visión General** | Introducción, objetivos del proyecto y casos de uso | [Leer Overview](docs/01-overview.md) |
| **02. Arquitectura** | Stack tecnológico, componentes y flujo de datos | [Ver Arquitectura](docs/02-architecture.md) |
| **03. API Reference** | Contratos de endpoints, autenticación y payloads | [Ver Endpoints](docs/03-api-reference.md) |
| **04. Modelos & Prompts** | Lógica de prompts, contexto de memoria y parámetros | [Ver Configuración](docs/04-prompts-and-models.md) |

---

## 🛠️ Arquitectura General

```mermaid
flowchart TD
    User([Cliente / Frontend]) -->|HTTP / WebSocket| Gateway[API Gateway / FastAPI]
    Gateway --> Auth[Módulo de Autenticación]
    Gateway --> Engine[Motor de Orquestación LLM]
    Engine --> Cache[(Contexto / Sesiones)]
    Engine --> Provider[Proveedores de Inferencia LLM]
```

> [!TIP]
> Puedes abrir este repositorio directamente como una bóveda en **Obsidian** para editar notas con enlaces bidireccionales y vista de grafo.
