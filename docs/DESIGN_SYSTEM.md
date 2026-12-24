# Design System Specification

This document details the visual tokens, typography, and component specifications for the **School Fee Management System**.

---

## 1. Color System (Tokens)

All colors are exposed as CSS custom properties in `frontend/app/globals.css`.

### Brand
| Token | Variable | Hex Value | Usage |
| :--- | :--- | :--- | :--- |
| **Primary** | `--color-primary` | `#2563EB` | Primary buttons, active nav items, key highlights |
| **Primary Hover** | `--color-primary-hover` | `#1D4ED8` | Hover state for primary actions |
| **Secondary** | `--color-secondary` | `#EFF6FF` | Soft brand badge backgrounds, active item highlights |
| **Accent** | `--color-accent` | `#06B6D4` | Focus rings, secondary highlights |

### Layout & Surface
| Token | Variable | Hex Value | Usage |
| :--- | :--- | :--- | :--- |
| **Background** | `--color-bg` | `#FFFFFF` | Main application background |
| **Surface** | `--color-surface` | `#F8FAFC` | Card surfaces, table header rows, input backgrounds |
| **Sidebar** | `--color-sidebar` | `#0F172A` | Deep navy sidebar background |
| **Sidebar Hover** | `--color-sidebar-hover` | `#1E293B` | Sidebar navigation item hover |
| **Border** | `--color-border` | `#E2E8F0` | Card borders, dividers, table cell lines |
| **Border Dark** | `--color-border-dark` | `#CBD5E1` | Input focus borders, emphasized outlines |

### Typography
| Token | Variable | Hex Value | Usage |
| :--- | :--- | :--- | :--- |
| **Main Text** | `--color-text` | `#0F172A` | Headings, primary content, table values |
| **Secondary Text** | `--color-text-secondary` | `#64748B` | Labels, subtitles, metadata |
| **Muted Text** | `--color-text-muted` | `#94A3B8` | Placeholders, disabled states, timestamps |

### Status
| Status | Text Color | Variable | Background Color | Variable |
| :--- | :--- | :--- | :--- | :--- |
| **Success** | `#16A34A` | `--color-success` | `#F0FDF4` | `--color-success-bg` |
| **Warning** | `#F59E0B` | `--color-warning` | `#FFFBEB` | `--color-warning-bg` |
| **Error** | `#DC2626` | `--color-error` | `#FEF2F2` | `--color-error-bg` |
| **Info** | `#0284C7` | `--color-info` | `#F0F9FF` | `--color-info-bg` |

---

## 2. Typography Scale

* **Font Family**: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif
* **Display / H1**: `24px` (`1.5rem`), SemiBold (600), Line height `1.25`
* **H2**: `20px` (`1.25rem`), SemiBold (600), Line height `1.3`
* **H3**: `16px` (`1rem`), SemiBold (600), Line height `1.4`
* **Body**: `14px` (`0.875rem`), Regular (400), Line height `1.5`
* **Small / Caption**: `12px` (`0.75rem`), Medium (500), Line height `1.4`

---

## 3. Radii & Spacing

* `--radius-sm`: `4px`
* `--radius-md`: `6px`
* `--radius-lg`: `8px`
* `--radius-xl`: `12px`
* `--radius-full`: `9999px`

---

## 4. Design Guidelines & Prohibited Patterns

* **Prohibited**: Heavy dark gradients, particle meshes, purple-on-black accents, over-nested cards, icon-stuffed bento boxes.
* **Encouraged**: Clean white/light surfaces, crisp 1px borders (`#E2E8F0`), strong contrast typography, deep navy sidebar (`#0F172A`), purposeful status badges.
