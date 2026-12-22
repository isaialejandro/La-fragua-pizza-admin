(function () {
  const form = document.getElementById("login");
  const err = document.getElementById("login-err");
  const show = document.getElementById("show");
  const pass = document.getElementById("pass");
  // One message for every refusal, whatever the reason: a different message
  // for "no such account" would tell a guesser which usernames exist.
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const ok = [...form.querySelectorAll("[data-rules]")].every((el) => !V.required(el.value));
    err.hidden = true;
    if (!ok) {
      [...form.querySelectorAll("[data-rules]")].find((el) => V.required(el.value))?.focus();
    } else {
      err.hidden = false; // the server decides; the mockup only shows the refusal
    }
  });
  show.addEventListener("click", () => {
    const on = pass.type === "password";
    pass.type = on ? "text" : "password";
    show.setAttribute("aria-pressed", on);
    show.setAttribute("aria-label", on ? "Ocultar contraseña" : "Mostrar contraseña");
  });
})();
