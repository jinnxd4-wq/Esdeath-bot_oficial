# v2.6.163

- IA de texto SOLO con FreeLLMAPI (IA propia de Jinn): Alyacore eliminado de la ruta de IA (sigue solo en descargas) y fuera el fallback de texto de terceros.
- Reintentos con espera creciente (3 intentos, tope 20-25 s por intento); si la IA está caída, mensaje claro en el chat, nunca silencio ni error crudo. Sin reintento estricto del agente contra un servidor caído.
- !version, !freellm y el conocimiento del bot actualizados: FreeLLMAPI es la única IA.
- !math más difícil por niveles (operaciones combinadas, paréntesis, división exacta, cuadrados, raíces, porcentajes, ecuaciones y factorial) y recompensa según dificultad: facil 600-1.200, medio 1.500-3.000, dificil 3.200-5.800, imposible 6.000-9.500, imposible2 10.000-16.000 coins; tiempo 30-90 s según nivel.
