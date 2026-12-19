/**
 * Interface copy, in both languages.
 *
 * Spanish is the source of truth: the shop runs in Spanish and `es` is what
 * someone reads when a key is missing anywhere else. `en` is declared as
 * `typeof es`, so adding a Spanish key without its English counterpart is a
 * type error rather than a string that quietly falls back in production.
 *
 * Content language is a different thing entirely (ADR-0003): an ingredient
 * carries `name_es` and `name_en` as real columns. This file is the chrome.
 */

export const LOCALES = ["es", "en"] as const;

export type Locale = (typeof LOCALES)[number];

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

const es = {
  "app.name": "La Fragua",
  "app.subtitle": "Administración",
  "app.skipToContent": "Saltar al contenido",

  "nav.label": "Navegación principal",
  "nav.ingredients": "Ingredientes",
  "nav.categories": "Categorías",
  "nav.packages": "Presentaciones",
  "nav.settings": "Configuración",

  "auth.signIn": "Iniciar sesión",
  "auth.signOut": "Cerrar sesión",
  "auth.email": "Correo electrónico",
  "auth.password": "Contraseña",
  "auth.signingIn": "Iniciando sesión…",
  "auth.failed": "Correo o contraseña incorrectos.",
  "auth.required": "Inicia sesión para continuar.",
  "auth.sessionExpired": "Tu sesión expiró. Inicia sesión de nuevo.",
  "auth.checking": "Verificando tu sesión…",

  "error.forbidden.title": "No tienes permiso para ver esto",
  "error.forbidden.body": "Pide a un administrador que te asigne el permiso necesario.",
  "error.notFound.title": "Esta página no existe",
  "error.notFound.body": "Revisa la dirección o vuelve al inicio.",
  "error.unexpected.title": "Algo salió mal",
  "error.retry": "Reintentar",
  "error.goHome": "Ir al inicio",

  "prefs.language": "Idioma",
  "prefs.theme": "Tema",
  "prefs.theme.light": "Claro",
  "prefs.theme.dark": "Oscuro",
  "prefs.theme.toLight": "Cambiar a tema claro",
  "prefs.theme.toDark": "Cambiar a tema oscuro",

  "user.menu": "Cuenta",
  "user.noRole": "Sin rol asignado",
} as const;

const en: Record<keyof typeof es, string> = {
  "app.name": "La Fragua",
  "app.subtitle": "Administration",
  "app.skipToContent": "Skip to content",

  "nav.label": "Main navigation",
  "nav.ingredients": "Ingredients",
  "nav.categories": "Categories",
  "nav.packages": "Purchase packages",
  "nav.settings": "Settings",

  "auth.signIn": "Sign in",
  "auth.signOut": "Sign out",
  "auth.email": "Email address",
  "auth.password": "Password",
  "auth.signingIn": "Signing in…",
  "auth.failed": "Wrong email or password.",
  "auth.required": "Sign in to continue.",
  "auth.sessionExpired": "Your session expired. Please sign in again.",
  "auth.checking": "Checking your session…",

  "error.forbidden.title": "You do not have permission to see this",
  "error.forbidden.body": "Ask an administrator to grant you the permission you need.",
  "error.notFound.title": "This page does not exist",
  "error.notFound.body": "Check the address, or go back to the start.",
  "error.unexpected.title": "Something went wrong",
  "error.retry": "Try again",
  "error.goHome": "Go to the start",

  "prefs.language": "Language",
  "prefs.theme": "Theme",
  "prefs.theme.light": "Light",
  "prefs.theme.dark": "Dark",
  "prefs.theme.toLight": "Switch to light theme",
  "prefs.theme.toDark": "Switch to dark theme",

  "user.menu": "Account",
  "user.noRole": "No role assigned",
};

export type MessageKey = keyof typeof es;

export const messages: Record<Locale, Record<MessageKey, string>> = { es, en };

/** What each language calls itself. Never translated -- that is the point. */
export const LANGUAGE_NAMES: Record<Locale, string> = {
  es: "Español",
  en: "English",
};
