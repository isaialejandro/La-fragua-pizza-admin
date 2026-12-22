(function () {
/**
 * Field validation rules, shared by the app and the design mockups.
 *
 * Each rule takes the raw text a person typed and returns an error code, or
 * null when the value is acceptable. Codes, not sentences: the screen turns a
 * code into a message in the operator's language, so the rules stay the same
 * in every locale.
 *
 * The mockups compile this file to plain JavaScript (see
 * docs/design/mockups/build.py), so a rule changed here changes the mockups too.
 */
/** A text value is empty once surrounding spaces are removed. */
function isBlank(value) {
    return value.trim() === "";
}
function required(value) {
    return isBlank(value) ? "required" : null;
}
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function email(value) {
    if (isBlank(value))
        return null;
    return EMAIL.test(value.trim()) ? null : "email";
}
/** Ten digits, spaces and dashes allowed in between. Mexican numbers. */
function phone(value) {
    if (isBlank(value))
        return null;
    const digits = value.replace(/[\s-]/g, "");
    return /^\d{10}$/.test(digits) ? null : "phone";
}
/** Tax id: 12 characters for a company, 13 for a person. */
const RFC = /^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/;
function rfc(value) {
    if (isBlank(value))
        return null;
    const v = value.trim().toUpperCase();
    return v.length === 12 || v.length === 13 ? (RFC.test(v) ? null : "rfc") : "rfc";
}
function integer(value) {
    if (isBlank(value))
        return null;
    return /^-?\d+$/.test(value.trim()) ? null : "integer";
}
/** A positive or zero decimal with at most `places` digits after the point. */
function decimal(value, places = 2) {
    if (isBlank(value))
        return null;
    const v = value.trim();
    const pattern = new RegExp(`^\\d+(\\.\\d{1,${places}})?$`);
    return pattern.test(v) ? null : "decimal";
}
/** A money amount: decimal, up to two places, greater than zero. */
function money(value, max = 1000000) {
    if (isBlank(value))
        return null;
    const err = decimal(value, 2);
    if (err)
        return "money";
    const n = Number(value.trim());
    return n > 0 && n <= max ? null : "money";
}
function range(value, min, max) {
    if (isBlank(value))
        return null;
    const n = Number(value.trim());
    if (!Number.isFinite(n))
        return "range";
    return n >= min && n <= max ? null : "range";
}
function percent(value, max = 30) {
    var _a;
    if (isBlank(value))
        return null;
    return (_a = integer(value)) !== null && _a !== void 0 ? _a : range(value, 0, max);
}
function maxLength(value, max) {
    return value.length > max ? "maxLength" : null;
}
function minLength(value, min) {
    if (isBlank(value))
        return null;
    return value.trim().length < min ? "minLength" : null;
}
/** HH:MM, 24-hour clock. */
function time(value) {
    if (isBlank(value))
        return null;
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
    return m ? null : "time";
}
/** A calendar date written YYYY-MM-DD that actually exists (no 31 February). */
function date(value) {
    if (isBlank(value))
        return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (!m)
        return "date";
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const probe = new Date(Date.UTC(y, mo - 1, d));
    const real = probe.getUTCFullYear() === y && probe.getUTCMonth() === mo - 1 && probe.getUTCDate() === d;
    return real ? null : "date";
}
/** `from` must not be later than `to`. ISO dates or datetimes compare as text. */
function dateOrder(from, to) {
    if (isBlank(from) || isBlank(to))
        return null;
    return from.trim() <= to.trim() ? null : "dateOrder";
}
/** Spanish wording for each code. The app keeps its own copy in i18n. */
const MESSAGES = {
    required: "Este campo es obligatorio.",
    email: "Escribe un correo válido, por ejemplo nombre@correo.com.",
    phone: "Escribe un teléfono de 10 dígitos.",
    rfc: "El RFC debe tener 12 o 13 caracteres válidos.",
    integer: "Escribe un número entero.",
    decimal: "Escribe un número con hasta 2 decimales.",
    money: "Escribe un monto mayor que cero, con hasta 2 decimales.",
    range: "El valor está fuera del rango permitido.",
    maxLength: "El texto es demasiado largo.",
    minLength: "El texto es demasiado corto.",
    time: "Escribe una hora válida, por ejemplo 19:30.",
    date: "Escribe una fecha válida con el formato AAAA-MM-DD.",
    dateOrder: "La fecha de inicio no puede ser posterior a la de fin.",
    percent: "Escribe un porcentaje entre 0 y 30.",
};

window.V = { isBlank, required, email, phone, rfc, integer, decimal, money, range, percent, maxLength, minLength, time, date, dateOrder, MESSAGES };
})();
