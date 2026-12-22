"""Page map: output file -> (title, active nav key, breadcrumb, body fragment, script fragment)."""
PAGES = {
  "login.html":       ("Iniciar sesión", None, "Acceso", "login.html", "login.js"),
  "index.html":       ("Inicio", "", "Pantallas", "index.html", ""),
  "caja.html":        ("Caja", "register", "Operación / Caja", "caja.html", "caja.js"),
  "comandas.html":    ("Comandas", "orders", "Operación / Comandas", "comandas.html", ""),
  "cocina.html":      ("Cocina", "kitchen", "Operación / Cocina", "cocina.html", ""),
  "mesas.html":       ("Mesas", "tables", "Operación / Mesas", "mesas.html", ""),
  "promociones.html": ("Promociones", "promo", "Catálogo y ventas / Promociones", "promociones.html", ""),
  "inventario.html":  ("Inventario", "inventory", "Catálogo y ventas / Inventario", "inventario.html", ""),
  "facturas.html":    ("Facturas", "invoice", "Catálogo y ventas / Facturas", "facturas.html", ""),
  "finanzas.html":    ("Finanzas", "finance", "Catálogo y ventas / Finanzas", "finanzas.html", ""),
  "resumen.html":     ("Resumen", "dash", "Análisis / Resumen", "resumen.html", ""),
  "clientes.html":    ("Clientes", "clients", "Análisis / Clientes", "clientes.html", ""),
  "reportes.html":    ("Reportes", "reports", "Análisis / Reportes", "reportes.html", ""),
}
