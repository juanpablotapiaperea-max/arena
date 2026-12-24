# Decisiones y supuestos (sección 19)

Registro de lo que la especificación no definía o donde chocaba con otra cosa. Cada valor es editable salvo que se indique.

## Confirmadas por el dueño de la app

| Tema | Decisión |
|---|---|
| Ventaja de local | 1.1 en liga y en playoffs normales; 1.0 solo en sedes neutrales (finales a partido único). Diferente a la app anterior, que usaba 1.0 en todos los playoffs. |
| Modo de simulación por defecto | Realista (ruido ×0.4), aleatoriedad 30. |
| Repositorio | `arena`, nuevo. El repo de Base44 solo se usó para leer la fórmula original. |
| Construcción | Se construyen las 5 fases de corrido, sin pausas de aprobación entre fases. |

## Pendientes de confirmar

- **Promedio de 5.47 goles.** Con los atributos actuales de los 54 equipos, la fórmula original sin cambios da **≈6.2 goles por partido** (≈5.9 en sede neutral). El export de la app anterior lo confirma: las OHL recientes de 54 equipos promediaron 6.20 (17,946 goles en 2,893 partidos), y el 5.47 sale de mezclar ligas antiguas con equipos más débiles (por ejemplo, 4.5 en OHL de 40 equipos). La prueba automática fija el valor real (5.9–6.5). Si se quiere volver a 5.47 basta con bajar `baseGoals` de 2.8 a ≈2.45.

## Historial importado
- 171 ediciones desde el export de la app anterior (`data/legacy/historial-base44.md`); 40 traen el top 3 de su tabla.
- Los títulos y subcampeonatos por equipo cuadran exactamente con la sección 17 (prueba automática).
- Las competiciones que ya no existen (LAB CUP, TECATE, FSLH, 32PLAYS, Especial 151, THEBIG10, Liga del siglo, etc.) solo quedan en el historial.

## Supuestos tomados

### Motor
- Tiempo extra activado por defecto en todas las competiciones (como en la app anterior): gol de oro para el ganador, puntos 2 y 1.
- El sesgo secreto multiplica los goles esperados *después* del tope 0.2–8 y se vuelve a topar. Nunca entra en `expected` (cuotas, probabilidades).
- Tiros: `goles + Poisson(26 · (λ/2.9)^0.4 · estilos − goles)`, mínimo goles + 3.
- Penalizaciones: Poisson(3 × estilo) por equipo. Un gol es de power play si cae en los 2 minutos (escalados) posteriores a una penalización rival.
- Más/menos: no cuenta en power play; suman la línea y pareja del autor y restan una línea y pareja rivales elegidas por peso.
- Asistencias: primera con 90 %, segunda con 65 %.
- MVP: goles×3 + asistencias×2 + gol ganador + más/menos×0.25 (+1.5 si ganó). Porteros: (porcentaje de atajadas − 0.88)×40, +4 por blanqueada.
- Los defensas anotan con un cuarto del peso de un delantero de la misma línea.
- Periodos de reproducción de 5 minutos; tiempo extra de 2 minutos.
- Contraataque: pesos de goles por periodo 0.85 / 0.95 / 1.30.

### Plantillas
- 20 jugadores = 2 porteros + 6 defensas + 12 delanteros, y la alineación usa 1 + 6 + 12. Por lo tanto **el único suplente es el segundo portero**, que queda 8–15 puntos abajo. Los "suplentes 8–15 abajo" de la sección 6 solo aplican a él.
- Forma y moral inicial en 50 (neutras), para que el rating inicial reproduzca exactamente la sección 17.
- Salario: 150 K + 1.7 M × ((atributo − 55)/45)³, ×0.6 si es menor de 22, ×0.85 si es mayor de 32. Resultado: entre 10 y 22 M por club (media 17 M).
- Potencial: atributo + (26 − edad) × 0.5–2 + 0–2, tope 100.
- Estrategia de IA asignada al azar (determinista) entre las 5.
- Colores generados con el ángulo áureo; el administrador los edita.

### Datos y seguridad
- Tablas y columnas en inglés (`snake_case`); toda la interfaz en español.
- Espectadores y dueños entran con nombre y código: el nombre se convierte en un correo sintético `nombre@usuarios.arena.app` y el código es la contraseña de Supabase Auth, que se guarda con hash. Códigos de 8 caracteres.
- Administrador: correo, contraseña y app autenticadora (TOTP de Supabase). `is_admin()` exige `aal2`. Se puede desactivar con el ajuste `admin_require_mfa` solo para pruebas.
- La semilla y el sesgo aplicado de cada partido viven en `match_secrets` (solo administrador): con la semilla pública alguien podría recalcular el partido y descubrir un sesgo.
- Durante un evento en vivo la línea de tiempo no es legible directamente; la función `live_timeline()` entrega solo las jugadas ya ocurridas según el reloj del servidor.
- Presupuesto y estrategia de IA en `team_private` (administrador y dueño de ese club).
- Tablas añadidas a las 25 de la sección 16: `team_private`, `edition_teams`, `match_secrets`, `odds_offers`, `bet_leagues`, `bet_league_members`, `achievements`, `notifications`, `owner_wishlist`, `classics`, `admin_ranking_adjustments`, `ai_usage`.
- Los atributos del equipo se recalculan con un trigger de base de datos cada vez que cambia un jugador.

### Proyecto de Supabase
- Proyecto `mtcitbfyizdlllfvoxka` (us-east-1). Instalado por la Management API: esquema, seed, historial y la función `admin-users`.
- Registro público desactivado (`disable_signup`): solo el administrador crea cuentas, desde la función `admin-users`.
- La clave pública es del formato nuevo `sb_publishable_…` (equivale a la anon key) y va en `VITE_SUPABASE_ANON_KEY`.

### Valores iniciales de configuración
- Bono diario de créditos: 100. Margen de la casa: 6 %. Tope de apuesta de club: 10 % del presupuesto.
- Precio de entrada 45 USD; aforo genérico por nivel: 6 000 / 9 000 / 12 000 / 16 000.
- Premios por ronda (×peso de la competición): campeón 3 M, subcampeón 1.8 M, semifinal 1 M, cuartos 600 K, octavos 350 K, playoffs 200 K.
- Tope diario de gasto de IA: 1 USD (a confirmar).
- Probabilidades: 10 000 simulaciones; el servidor las reparte en varias pasadas para no exceder el límite de CPU de las Edge Functions.
- CENTENARIO: el contador incluye las 171 ediciones importadas, así que el primero sale al finalizar la edición 200.

## Fases 2 a 4: calendario, días de competencia, mercado y pulido

### Planificador y días de competencia
- El generador reparte las unidades (jornadas y rondas) de todas las ediciones activas en días, respetando el máximo de partidos por día; el admin después arrastra bloques entre días, une o borra días y agrega unidades sueltas. Los avisos (día demasiado cargado, rondas fuera de orden) se muestran sin bloquear.
- **Ráfagas:** el tamaño de cada ráfaga se calcula para que todos los partidos del día quepan en la ventana horaria. La última ráfaga de un bloque toma todo lo que quede.
- **Eventos en vivo:** se detectan clásicos con una puntuación de 0 a 100 (rivalidad marcada, cercanía en ranking, finales). Si ninguno califica, salen en vivo los mejores clásicos del día, **mínimo 3** y máximo 24 por día. Solo hay un vivo a la vez; los vivos de una ronda empiezan después de las ráfagas de las que dependen, las finales van al final y un resumen cierra el día.
- Prueba de carga real (OHL + Primera + Segunda, 359 partidos): el día dura ≈357 min con 3 vivos y cada tick tarda ≈1.8 s (p50).
- El marcador de un vivo nunca se adelanta: la línea de tiempo solo se lee con `live_timeline`, que entrega los eventos ya ocurridos según el reloj del servidor.

### Apuestas
- Cuotas exactas con Poisson y margen de la casa; mercados de largo plazo (campeón, playoffs, descenso) con Monte Carlo (presupuesto de 300 mil simulaciones por cálculo).
- Los sesgos secretos del admin nunca entran en las cuotas ni en los goles esperados.
- El bono diario y el cobro de apuestas pasan por funciones de servidor que activan la bandera `arena.trusted`; sin ella, un usuario no puede modificar sus propios créditos.
- Ligas privadas entre amigos con código de invitación de 6 caracteres; la tabla ordena por ganancia neta. Logros calculados a partir del historial de boletas.

### Mercado, draft y cierre
- Valor de jugador por rating, edad, potencial y contrato; el vendedor pide más y el comprador ofrece menos, con hasta 3 rondas de negociación.
- Los intercambios mantienen siempre la plantilla en 2 porteros, 6 defensas y 12 delanteros. Las dos mitades de un intercambio se guardan juntas o ninguna; al cerrar la ventana y al terminar el draft se recortan o completan las plantillas.
- Draft por orden inverso del ranking; el dueño elige su turno o el sistema elige por él al vencer el tiempo.
- El cierre de temporada muestra una vista previa (ascensos, descensos, puntos de ranking, retiros) antes de aplicarse.

### Prensa
- Las notas se escriben con Claude (modelo `claude-opus-5-5`) si existe el secreto `ANTHROPIC_API_KEY` en las funciones de Supabase. **Hoy no está configurado**, así que se usan plantillas en español; al agregar la clave cambia solo, sin tocar código.
- Las jornadas que tuvieron vivos no generan una nota de jornada aparte (ya tienen su crónica).

### Estadios
- Apagados por defecto (`stadiums_enabled = false`). El admin los ve y edita siempre; los espectadores solo cuando se encienden. La ventaja de local extra del estadio es pequeña y editable.

### Accesibilidad
- Tamaño de texto, alto contraste, movimiento reducido, fuente de alta legibilidad (Atkinson Hyperlegible), paleta segura para daltonismo, enlaces subrayados, anuncios para lector de pantalla, sonidos y vibración. Cada persona elige en su perfil o con el botón ♿; respeta también las preferencias del sistema.

### Ritmo rápido y fin de temporada
- El motor despierta cada 15 segundos (pg_cron) con un candado (`acquire_tick_lease`) para que dos ejecuciones nunca procesen lo mismo.
- Ráfagas cada minuto; su tamaño crece para que todo termine en ~5 h. Vivos de 5 min con 30 s entre uno y otro; se programan tantos como quepan mientras corren las ráfagas.
- «Indicar fin de temporada» (Planificador): reanuda el día en pausa, rehace los días planeados y reparte todo lo que falta hasta la fecha elegida, con hora límite por día. Los días arrancan solos (si uno se quedó sin jugar, se juega en cuanto se pueda).
- Board: tablas de varias ligas recalculadas en el navegador con cada resultado recibido en tiempo real.

### Ascenso de Segunda por liguilla
- Ascienden 6: campeón y subcampeón de la liguilla de Segunda, los dos semifinalistas eliminados y los 2 mejores de los eliminados en cuartos (desempate: lugar en la tabla regular).
- Descienden los 6 últimos de la tabla regular de Primera.
- Para volver al ascenso por tabla, poner `promotionVia: "table"` en la configuración de Segunda. El administrador puede corregir todo en la vista previa del cierre.

### Salón de la fama, premios y Balón de Oro
- Al terminar cada competición se entregan solos: Goleador, Asistidor, MVP del torneo (más MVP de partido) y Mejor portero (más porterías en cero, luego % de atajadas; mínimo 25% de los partidos).
- Cada equipo tiene vitrina (títulos del historial y de ARENA), placas de récords con su camiseta (goles, asistencias, MVP, partidos) y los premios de sus jugadores.
- Balón de Oro: la fórmula propone 10 nominados (goles 1, asistencias 0.75, MVP 2, gol del triunfo 1, hat-trick 2, portería en cero 3, atajadas 0.025; jugador clave: 120 × su parte de la producción del equipo, portero titular ≈ 10%; campeón 30, subcampeón 18, semifinal 10; todo × peso del torneo). Segunda División no cuenta. El puntaje solo lo ve el administrador; los espectadores ven a los nominados en orden alfabético con estadísticas, edad y logros. El administrador elige al ganador en Admin → Premios.

### Fecha de inicio de eliminatorias
- Cada torneo puede tener una fecha en la que empiezan sus eliminatorias (Admin → Competiciones). El planificador pone la liga antes y las eliminatorias desde ese día.
- La fecha manda también sobre lo ya planeado: al guardarla, y cada vez que el motor va a jugar una ronda, las eliminatorias que estén en un día anterior (planeado o en curso, sin haber empezado) pasan al primer día planeado desde esa fecha; si no hay ninguno, quedan sin planear para ponerlas después.
- Una ronda no se arma mientras falte algún partido de jornadas anteriores (revisión barata antes de recalcular la competición).
- Al arrancar un día, las rondas de cada torneo se ordenan solas (cuartos antes que semis, jornada 1 antes que 2), respetando cómo se intercalan los torneos. Si aun así una ronda queda antes que la anterior, el motor les intercambia el turno en lugar de esperar.

### Lesiones por partidos
- Una lesión dura de 1 a 10 partidos de su equipo (antes eran días de competencia; con decenas de partidos al día se acumulaban y llegó a haber 38% de jugadores lesionados). Cada partido que juega el equipo, sus lesionados descuentan uno. El cansancio sigue pendiente para el cierre de temporada.
- Balón de Oro v3: la parte de la producción del equipo se mide contra sus goles reales del marcador (los goles de suplentes de relleno, cuando había muchas lesiones, no quedaron a nombre de nadie e inflaban a los pocos que sí sumaban), con un colchón de 10 para torneos cortos. Atajadas 0.015.
- Se repitieron con equipos sanos las eliminatorias jugadas con lesionados el 26 de noviembre (un cuarto de Primera y una semi de Segunda): se deshizo su resultado, estadísticas, taquilla y moral.

### Top histórico de jugadores
- Pestaña Datos → Top histórico: cada jugador con lo que ha hecho en todas las temporadas y competiciones de ARENA (incluye retirados): partidos, goles, asistencias, puntos, promedios por partido, MVP, títulos (competiciones que ganó su equipo con él) y premios individuales. Porteros aparte: victorias, porterías en cero, % de atajadas y goles en contra por partido. Los promedios piden al menos 20 partidos.
- El historial importado de Base44 no tiene estadísticas por jugador, así que el top empieza con ARENA.
- El top histórico se ordena por **Valor**: goles + asistencias + 2 por MVP (porteros: victorias + 3 por portería en cero + 2 por MVP) y 15 por título, todo por el peso de la competición con Primera = 1 (OHL y ALL STARS 1, CHAMPIONS 1.25, COPA 0.75, Segunda 0.25). No es lo mismo destacar en Segunda que en Primera. Cada jugador muestra su desglose por competición. En "Mejor media" (solo administrador) cada jugador lleva la división de su equipo y se puede filtrar por división.

## Temporada 3: modo director, experiencias y gala
- **Modo director** (Admin → Modo director): ya no hay días automáticos. El administrador arranca los torneos que quiera en el orden que quiera y decide qué se juega: un partido, la siguiente jornada o "hasta la jornada N". Los resultados salen uno a uno (velocidad Con drama / Normal / Rápido) y todos los ven al momento.
- **Destacados**: al llegar a cada jornada se apartan solos los 2 mejores clásicos/duelos (puntaje de derbi ≥ umbral) y en eliminatorias los cuartos, semis y final. Quedan como eventos en vivo pendientes; el administrador los lanza ("En vivo" o "Experiencia"), o los marca/desmarca a mano (⭐ destacado, ✨ experiencia). Una ronda de eliminación no avanza hasta jugar sus vivos.
- **Modo experiencia**: semifinales y finales (y lo que el director elija). Presentación (torneo, "VS", figuras del partido, ¡a jugar!), goles a pantalla completa con los colores del equipo, cortes de periodo, y ceremonia final con trofeo, confeti y MVP.
- **Cansancio**: cuenta los partidos de las últimas 2 horas y resta como máximo 10%.
- **Gala del Balón de Oro** (Admin → Gala): nominados automáticos (5 por categoría): Revelación (≤22 años), Guante de Oro, Muro del año (defensa), Rey de las asistencias, Bota de Oro, Jugador decisivo, Estrella de Segunda División, Equipo ideal y Balón de Oro (3.º, 2.º y ganador). El administrador elige ganadores y conduce la gala paso a paso; los espectadores la ven sincronizada en /gala. Al cerrarla, los premios quedan en la vitrina de cada jugador.
- **Inicio nuevo**: vivos y gala arriba, tu equipo (próximo partido, racha, figuras), el torneo en juego (tabla, goleadores, asistidores y la carrera por el título), figuras en racha y resultados. **Fichas de jugador** en /jugadores/:id con trayectoria, últimos partidos, premios y títulos.
