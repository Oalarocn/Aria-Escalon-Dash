# 💰 Presupuesto Personal

Aplicación web personal para administrar tu presupuesto, inversiones, provisiones y ahorros.
No necesita servidor ni base de datos: todo funciona en el navegador y **los datos se guardan
localmente** (no se reinician al cerrar y volver a abrir). Es gratis y no escala costos.

## Funcionalidades

- **Inicio de sesión simple** con usuario y contraseña (guardados solo en tu dispositivo).
- **Presupuesto en 12 categorías** con el rango recomendado de cada una y cuánto debería ir
  asignado según tu ingreso mensual:

  | Categoría | Rango recomendado |
  |---|---|
  | Casa | 20–30% |
  | Supermercado | 7–12% |
  | Transporte | 5–10% |
  | Gestión de riesgos | 2–6% |
  | Entretenimiento | 4–9% |
  | Ahorro de emergencia | 5% |
  | Deudas | 5% |
  | Ropa | 1–3% |
  | Gastos médicos | 2–8% |
  | Educación | 8–20% |
  | Misceláneos | 6–12% |
  | Inversiones a largo plazo | 5–10% |

  Ves cuánto **debe** ir (rango) y cuánto **asignas** tú, con aviso si te sales del rango y
  si el total llega al 100%.

- **Inversiones**: registra cada instrumento con su capital, tasa nominal anual y
  **capitalización** (semanal, mensual, anual o personalizada en meses). La app calcula el
  **rendimiento efectivo mensual y anual (TEA)** y la ganancia estimada por mes y por año.

- **Provisiones**: lista de gastos anuales (seguros, impuestos, regalos, vacaciones,
  suscripciones...) y cálculo de **cuánto guardar cada mes** (total anual ÷ 12).

- **Movimientos y ahorros**: agrega o sustrae dinero del saldo de ahorros; al sustraer se
  indica **desde qué categoría** salió. Incluye historial y gasto acumulado por categoría.

- **Dashboard** inicial con todo lo anterior resumido (gráfico de distribución, saldos,
  inversiones, provisiones y últimos movimientos).

- **Ajustes**: símbolo de moneda, cambiar contraseña, exportar/importar copia de seguridad
  (JSON) y borrar datos.

## Cómo usar

1. Abre `index.html` en tu navegador (doble clic o arrástralo a una pestaña).
2. Crea tu usuario y contraseña la primera vez.
3. Empieza por definir tu **ingreso mensual** en la pestaña *Presupuesto*.

### Publicarla gratis (opcional)

Como es estática, puedes subirla a **GitHub Pages** sin costo: activa Pages en el repositorio
y sirve la carpeta raíz. También funciona en cualquier hosting estático.

## Notas

- El login es una protección sencilla para uso personal: los datos viven en el
  almacenamiento local del navegador del dispositivo. Para moverlos a otro equipo usa
  *Exportar / Importar copia* en Ajustes.
- La sección de **provisiones** usa el modelo estándar (gasto anual ÷ 12). Si la captura que
  mencionaste sigue un cálculo distinto, indícamelo y lo ajusto.
