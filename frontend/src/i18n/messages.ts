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

  "auth.signIn": "Iniciar sesión",
  "auth.signOut": "Cerrar sesión",
  "auth.username": "Usuario",
  "auth.email": "Correo electrónico",
  "auth.password": "Contraseña",
  "auth.signingIn": "Iniciando sesión…",
  "auth.failed": "Usuario o contraseña incorrectos.",
  "auth.throttled": "Demasiados intentos. Espera unos minutos antes de volver a probar.",
  "auth.serverError": "El servidor no pudo procesar el inicio de sesión. Inténtalo de nuevo.",
  "auth.required": "Inicia sesión para continuar.",
  "auth.checking": "Verificando tu sesión…",
  "auth.unreachable": "No se pudo verificar tu sesión. El servidor no respondió.",

  "reset.link": "¿Olvidaste tu contraseña?",
  "reset.request.title": "Recuperar el acceso",
  "reset.request.intro":
    "Escribe el correo de tu cuenta y te enviamos un enlace para crear una contraseña nueva.",
  "reset.request.submit": "Enviar el enlace",
  "reset.request.sending": "Enviando…",
  "reset.request.sent.title": "Revisa tu correo",
  "reset.request.sent.body":
    "Si existe una cuenta con {email}, ahí está el enlace. Caduca en 15 minutos.",
  "reset.request.throttled":
    "Demasiadas solicitudes. Espera unos minutos antes de volver a probar.",
  "reset.backToSignIn": "Volver a iniciar sesión",

  "reset.form.title": "Nueva contraseña",
  "reset.form.intro": "Este enlace caduca 15 minutos después de haberlo pedido.",
  "reset.form.password": "Contraseña nueva",
  "reset.form.confirm": "Repite la contraseña",
  "reset.form.mismatch": "Las dos contraseñas no coinciden.",
  "reset.form.submit": "Guardar la contraseña",
  "reset.form.saving": "Guardando…",
  "reset.done.title": "Contraseña actualizada",
  "reset.done.body": "Ya puedes iniciar sesión con tu contraseña nueva.",
  "reset.expired.title": "Este enlace ya no sirve",
  "reset.expired.body":
    "Los enlaces caducan a los 15 minutos y solo se pueden usar una vez. Pide uno nuevo.",
  "reset.expired.again": "Pedir un enlace nuevo",

  "state.loading": "Cargando…",
  "state.reference": "Referencia:",
  "state.error.title": "No se pudo cargar",
  "state.forbidden.title": "Sin permiso",

  "catalog.section": "Catálogo",
  "catalog.count.one": "1 ingrediente",
  "catalog.count.other": "{count} ingredientes",
  "catalog.noCategory": "Sin categoría",
  "catalog.pagination": "Paginación de ingredientes",
  "catalog.empty.title": "Todavía no hay ingredientes",
  "catalog.empty.hint":
    "Agrega el primero desde el panel de administración. Una vez registrado, podrás darle unidad base, densidad y niveles objetivo.",
  "catalog.col.name": "Ingrediente",
  "catalog.col.category": "Categoría",
  "catalog.col.baseUnit": "Unidad base",
  "catalog.col.par": "Nivel objetivo",
  "catalog.col.min": "Mínimo",
  "catalog.col.unitCost": "Costo / unidad",

  "unit.g": "gramos",
  "unit.ml": "mililitros",
  "unit.each": "piezas",

  "error.forbidden.title": "No tienes permiso para ver esto",
  "error.forbidden.body": "Pide a un administrador que te asigne el permiso necesario.",
  "error.notFound.title": "Esta página no existe",
  "error.notFound.body": "Revisa la dirección o vuelve al inicio.",
  "error.retry": "Reintentar",
  "error.goHome": "Ir al inicio",

  "prefs.language": "Idioma",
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

  "auth.signIn": "Sign in",
  "auth.signOut": "Sign out",
  "auth.username": "Username",
  "auth.email": "Email address",
  "auth.password": "Password",
  "auth.signingIn": "Signing in…",
  "auth.failed": "Wrong username or password.",
  "auth.throttled": "Too many attempts. Wait a few minutes before trying again.",
  "auth.serverError": "The server could not process the sign-in. Please try again.",
  "auth.required": "Sign in to continue.",
  "auth.checking": "Checking your session…",
  "auth.unreachable": "Could not verify your session. The server did not answer.",

  "reset.link": "Forgot your password?",
  "reset.request.title": "Get back in",
  "reset.request.intro":
    "Type your account's email address and we will send a link to set a new password.",
  "reset.request.submit": "Send the link",
  "reset.request.sending": "Sending…",
  "reset.request.sent.title": "Check your email",
  "reset.request.sent.body":
    "If an account exists for {email}, the link is there. It expires in 15 minutes.",
  "reset.request.throttled": "Too many requests. Wait a few minutes before trying again.",
  "reset.backToSignIn": "Back to sign in",

  "reset.form.title": "New password",
  "reset.form.intro": "This link expires 15 minutes after it was requested.",
  "reset.form.password": "New password",
  "reset.form.confirm": "Repeat the password",
  "reset.form.mismatch": "The two passwords do not match.",
  "reset.form.submit": "Save the password",
  "reset.form.saving": "Saving…",
  "reset.done.title": "Password updated",
  "reset.done.body": "You can sign in with your new password now.",
  "reset.expired.title": "This link no longer works",
  "reset.expired.body":
    "Links expire after 15 minutes and can only be used once. Ask for a new one.",
  "reset.expired.again": "Ask for a new link",

  "state.loading": "Loading…",
  "state.reference": "Reference:",
  "state.error.title": "Could not load",
  "state.forbidden.title": "No permission",

  "catalog.section": "Catalogue",
  "catalog.count.one": "1 ingredient",
  "catalog.count.other": "{count} ingredients",
  "catalog.noCategory": "No category",
  "catalog.pagination": "Ingredient pagination",
  "catalog.empty.title": "No ingredients yet",
  "catalog.empty.hint":
    "Add the first one from the admin panel. Once it exists you can give it a base unit, a density and target levels.",
  "catalog.col.name": "Ingredient",
  "catalog.col.category": "Category",
  "catalog.col.baseUnit": "Base unit",
  "catalog.col.par": "Target level",
  "catalog.col.min": "Minimum",
  "catalog.col.unitCost": "Cost / unit",

  "unit.g": "grams",
  "unit.ml": "millilitres",
  "unit.each": "pieces",

  "error.forbidden.title": "You do not have permission to see this",
  "error.forbidden.body": "Ask an administrator to grant you the permission you need.",
  "error.notFound.title": "This page does not exist",
  "error.notFound.body": "Check the address, or go back to the start.",
  "error.retry": "Try again",
  "error.goHome": "Go to the start",

  "prefs.language": "Language",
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
