"""Builds every mockup page from src/. Run: python3 build.py

Icons are read from the app's own icon file, so the mockups and the app draw
from one source. Each page is assembled into the same shell, so navigation,
the header and the theme/drawer behaviour are defined once."""
import pathlib, re, html

import os

HERE = pathlib.Path(__file__).parent
# Where the source of truth lives. Inside the app it is frontend/src; inside the
# template copy, point LAFRAGUA_SRC at the template's src/ folder.
SRC = pathlib.Path(os.environ.get("LAFRAGUA_SRC", HERE.parents[2] / "frontend/src"))
ICON_TSX = SRC / "components/icons/Icon.tsx"

def load_icons():
    """Reads every entry of PATHS, in both shapes the file uses: a fragment
    spanning lines, and a one-line element."""
    src = ICON_TSX.read_text()
    body = src[src.index("const PATHS"):]
    out = {}
    for name, inner in re.findall(r"\n  (\w+): \(\n    <>\n(.*?)\n    </>\n  \),", body, re.S):
        out[name] = "\n".join(line.strip() for line in inner.splitlines() if line.strip())
    for name, inner in re.findall(r"\n  (\w+): (<.*?),\n", body):
        out.setdefault(name, inner)
    return out

def sprite(icons):
    syms = "".join(f'<symbol id="i-{n}" viewBox="0 0 24 24">{p}</symbol>' for n, p in icons.items())
    return f'<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>{syms}</defs></svg>'

def ico(name, cls="i"):
    return f'<svg class="{cls}" aria-hidden="true" focusable="false"><use href="#i-{name}"/></svg>'

NAV = [
    ("Operación", [("register", "Caja", "register", "caja.html"), ("orders", "Comandas", "orders", "comandas.html"),
                   ("kitchen", "Cocina", "kitchen", "cocina.html"), ("tables", "Mesas", "tables", "mesas.html")]),
    ("Catálogo y ventas", [("promo", "Promociones", "discount", "promociones.html"), ("inventory", "Inventario", "inventory", "inventario.html"),
                           ("invoice", "Facturas", "invoice", "facturas.html"), ("finance", "Finanzas", "finance", "finanzas.html")]),
    ("Análisis", [("dash", "Resumen", "dashboard", "resumen.html"), ("clients", "Clientes", "clients", "clientes.html"),
                  ("reports", "Reportes", "reports", "reportes.html")]),
]

ICON_NAMES = set()

def expand(body):
    """Replace {{name}} placeholders with the icon markup, and fail loudly on a
    name the icon file does not define."""
    def rep(m):
        name = m.group(1)
        if name not in ICON_NAMES:
            raise SystemExit(f"unknown icon: {name}")
        return ico(name)
    return re.sub(r"\{\{(\w+)\}\}", rep, body)

BARE = """<!DOCTYPE html>
<html lang="es"><head>
<meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/>
<meta name="color-scheme" content="light dark"/>
<title>{title} · La Fragua Pizza Mx · mockup</title>
<style>{css}</style>
</head>
<body>
{sprite}
{body}
<script>{app_js}</script>
{script}
</body></html>
"""

def bare(title, body, page_script, css, sprite_svg):
    """Pages without the app shell (sign-in): same design system, no rail."""
    return BARE.format(title=html.escape(title), css=css, sprite=sprite_svg, body=body,
                       app_js=(HERE / "assets/validate.js").read_text() + "\n" + (HERE / "src/app.js").read_text(),
                       script=f"<script>{page_script}</script>" if page_script else "")

def shell(title, active, crumb, body, page_script=""):
    app_js = (HERE / "assets/validate.js").read_text() + "\n" + (HERE / "src/app.js").read_text()
    rail_links = ""
    for group, items in NAV:
        rail_links += f'<h2>{group}</h2>'
        for key, label, icon, href in items:
            cur = ' aria-current="page"' if key == active else ""
            rail_links += f'<a href="{href}"{cur}>{ico(icon)}<span>{label}</span></a>'
    return f"""<!DOCTYPE html>
<html lang="es"><head>
<meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/>
<meta name="color-scheme" content="light dark"/>
<title>{html.escape(title)} · La Fragua Pizza Mx · mockup</title>
<link rel="stylesheet" href="assets/design.css"/>
</head>
<body>
<a class="skip" href="#main">Saltar al contenido</a>
{SPRITE}
<div class="app">
  <aside class="rail" aria-label="Navegación principal">
    <div class="mark"><span class="logo" aria-hidden="true">{ico("flame").replace('class="i"', 'class="i" style="width:30px;height:30px;color:var(--action)"')}</span><span>La Fragua<small>Pizza Mx</small></span></div>
    <nav class="nav">{rail_links}</nav>
    <p class="hint" style="margin-top:auto;padding:0 8px"><span class="pv-tag">Vista previa</span><br/>Datos de ejemplo. Nada se guarda.</p>
  </aside>
  <div class="scrim-nav" aria-hidden="true"></div>
  <div class="main">
    <header class="top">
      <button class="burger" data-burger aria-label="Abrir navegación" aria-expanded="false">{ico("menu")}</button>
      <div class="crumbs">{html.escape(crumb)}</div>
      <div class="grow"></div>
      <span class="pv-tag">Vista previa</span>
      <button class="iconbtn" data-theme-toggle aria-label="Cambiar a tema oscuro" aria-pressed="false"><span class="ico-moon">{ico("moon")}</span><span class="ico-sun">{ico("sun")}</span></button>
      <span class="who"><span class="avatar" aria-hidden="true">IA</span><span>Caja 1</span></span>
    </header>
    <main id="main" class="content" tabindex="-1">
{body}
    </main>
  </div>
</div>
<script>{app_js}</script>
{f'<script>{page_script}</script>' if page_script else ''}
</body></html>
"""

PAGES = {}   # filled by pages.py

VALIDATE_TS = SRC / "lib/validate.ts"
FRONTEND = SRC.parent  # the folder that holds node_modules and tsc

def compile_validators():
    """Compiles the shared rules to plain JavaScript, so the mockups run the
    same code the app tests. Types are removed by tsc; exports become window.V."""
    import subprocess, tempfile
    src = VALIDATE_TS.read_text()
    names = re.findall(r"^export (?:function|const) (\w+)", src, re.M)
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["npx", "tsc", str(VALIDATE_TS), "--target", "ES2019", "--module", "ES2015",
                        "--outDir", tmp, "--skipLibCheck"], cwd=FRONTEND, check=True, capture_output=True)
        js = (pathlib.Path(tmp) / "validate.js").read_text()
    js = re.sub(r"^export (function|const) ", r"\1 ", js, flags=re.M)
    js = re.sub(r"^export \{\};?$", "", js, flags=re.M)
    exposed = ", ".join(names)
    out = f"(function () {{\n{js}\nwindow.V = {{ {exposed} }};\n}})();\n"
    (HERE / "assets").mkdir(exist_ok=True)
    (HERE / "assets/validate.js").write_text(out)
    return out

def main():
    global SPRITE
    icons = load_icons()
    SPRITE = sprite(icons)
    ICON_NAMES.update(icons)
    (HERE / "assets").mkdir(exist_ok=True)
    # One design system for the app and the mockups: the app's tokens and
    # components. The mockups select the theme with data-theme rather than
    # Mantine's attribute, so the theme selectors are renamed for them.
    tokens = (SRC / "styles/tokens.css").read_text()
    tokens = tokens.replace('[data-mantine-color-scheme="dark"]', '[data-theme="dark"]')
    tokens = tokens.replace('[data-mantine-color-scheme="light"]', '[data-theme="light"]')
    faces = """@font-face{font-family:"Fraunces Variable";src:url("assets/fonts/fraunces-latin-wght-normal.woff2") format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:"Instrument Sans Variable";src:url("assets/fonts/instrument-sans-latin-wght-normal.woff2") format("woff2");font-weight:400 700;font-display:swap}
"""
    (HERE / "assets/design.css").write_text(faces + tokens + "\n" + (SRC / "styles/components.css").read_text())
    (HERE / "assets/app.js").write_text((HERE / "src/app.js").read_text())
    compile_validators()
    import pages
    css = (HERE / "assets/design.css").read_text()
    for file, (title, active, crumb, body_file, script_file) in pages.PAGES.items():
        body = expand((HERE / "src/pages" / body_file).read_text())
        script = (HERE / "src/pages" / script_file).read_text() if script_file else ""
        if active is None:
            (HERE / file).write_text(bare(title, body, script, css, SPRITE))
        else:
            (HERE / file).write_text(shell(title, active, crumb, body, script))
    # Every icon used directly in the shell must exist as well.
    for name in re.findall(r'ico\("(\w+)"', (HERE / "build.py").read_text()):
        if name not in icons: raise SystemExit(f"shell uses missing icon: {name}")
    print(f"built {len(pages.PAGES)} pages, {len(icons)} icons from {ICON_TSX.name}")

if __name__ == "__main__":
    main()
