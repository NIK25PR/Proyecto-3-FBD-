-- =====================================================================
-- Punto 6.2 - Paso 1 de la poblacion: sacar de ORACLE quien viajo con quien
-- Ejecutar en APEX: SQL Workshop > SQL Commands, y descargar el resultado
-- como CSV con el nombre participaciones.csv dentro de mongo/poblacion/.
--
-- Cada fila = un pasajero ACEPTADO en un viaje COMPLETADO, con su conductor.
-- Son exactamente los pares (viaje, pasajero, conductor) para los que RF1 y RF6
-- permiten escribir una resena o una calificacion. Asi Mongo usa los mismos ids
-- y nombres que Oracle (consistencia por identificadores compartidos).
--
-- De donde sale cada dato:
--   recorrido       -> VIAJE.id_viaje                        (estado = 'completado')
--   conductor       -> VEHICULO.id_conductor del viaje        (VIAJE no tiene id_conductor desde la entrega 2)
--   pasajero        -> SOLICITUD aceptada -> PARADA -> VIAJE
--   nombre          -> nombre || ' ' || apellidos
--   zona            -> LOCALIDAD.zona de la primera parada de cada viaje; la del conductor
--                      es la zona desde donde mas sale (STATS_MODE)
--   id_universidad  -> CONDUCTOR.universidad con la equivalencia del grupo:
--                      1 Andes, 2 Javeriana, 3 Nacional, 4 Rosario, 5 Externado, 6 La Sabana
-- =====================================================================

WITH origen AS (
  SELECT p.id_viaje, l.zona,
         ROW_NUMBER() OVER (PARTITION BY p.id_viaje ORDER BY p.id_parada) AS rn
  FROM parada p
  JOIN localidad l ON l.id_localidad = p.id_localidad
),
zona_conductor AS (
  SELECT ve.id_conductor, STATS_MODE(o.zona) AS zona
  FROM viaje v
  JOIN vehiculo ve ON ve.id_vehiculo = v.id_vehiculo
  JOIN origen o    ON o.id_viaje = v.id_viaje AND o.rn = 1
  GROUP BY ve.id_conductor
)
SELECT DISTINCT
       v.id_viaje,
       TO_CHAR(v.fecha_hora_llegada_estimada, 'YYYY-MM-DD"T"HH24:MI:SS"-05:00"') AS fecha_llegada,
       c.id_conductor,
       c.nombre || ' ' || c.apellidos                                           AS nombre_conductor,
       zc.zona                                                                  AS zona_conductor,
       CASE
         WHEN UPPER(c.universidad) LIKE '%ANDES%'     THEN 1
         WHEN UPPER(c.universidad) LIKE '%JAVERIANA%' THEN 2
         WHEN UPPER(c.universidad) LIKE '%NACIONAL%'  THEN 3
         WHEN UPPER(c.universidad) LIKE '%ROSARIO%'   THEN 4
         WHEN UPPER(c.universidad) LIKE '%EXTERNADO%' THEN 5
         WHEN UPPER(c.universidad) LIKE '%SABANA%'    THEN 6
       END                                                                      AS id_universidad,
       pa.id_pasajero,
       pa.nombre || ' ' || pa.apellidos                                         AS nombre_pasajero
FROM viaje v
JOIN vehiculo ve  ON ve.id_vehiculo  = v.id_vehiculo
JOIN conductor c  ON c.id_conductor  = ve.id_conductor
JOIN parada p     ON p.id_viaje      = v.id_viaje
JOIN solicitud s  ON s.id_parada     = p.id_parada
                 AND s.estado_solicitud = 'aceptada'
JOIN pasajero pa  ON pa.id_pasajero  = s.id_pasajero
LEFT JOIN zona_conductor zc ON zc.id_conductor = c.id_conductor
WHERE v.estado = 'completado'
ORDER BY v.id_viaje, pa.id_pasajero
