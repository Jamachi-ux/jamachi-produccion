# Producción JAMACHI

App interna de producción de JAMACHI (Flores, CABA): producción, talleres, administración y colaboradores.
Se instala en el celular (iPhone/Android) y en la compu desde el navegador.

- **Sitio:** https://jamachi-produccion.netlify.app (Netlify, se publica solo con cada cambio en este repositorio)
- **Base de datos e ingreso:** Supabase, proyecto `jamachi-produccion` (San Pablo)
- **Código:** este repositorio. Solo lleva la clave **pública** de Supabase; los datos están protegidos por las reglas de acceso de `supabase/schema.sql`.

## Archivos
| Archivo | Qué es |
|---|---|
| `index.html` | La app (las mismas secciones, cálculos e informes que tenía en Claude) |
| `platform.js` | Conecta la app con Supabase: ingreso, Face ID/huella, roles, tiempo real, archivos y descargas |
| `config.js` | Dirección y clave pública del proyecto de Supabase |
| `sw.js` | Hace la app instalable. **Para publicar una versión nueva, subí el número de `VERSION`** |
| `manifest.webmanifest`, `icons/` | Nombre, ícono y colores de la app instalada |
| `tutoriales/` | Videos de los tutoriales |
| `netlify.toml` | Configuración de Netlify (archivos de tizada en `/_blob/…`, caché) |
| `supabase/schema.sql` | Tablas, roles y reglas de acceso de la base |

## Roles
- **dueño** (José): ve y hace todo, autoriza usuarios.
- **gerente** (Yulisa): ve sueldos, pagos y presupuestos; puede borrar.
- **equipo**: ve lo de su trabajo; no ve sueldos, pagos, préstamos ni presupuestos; no puede borrar.
