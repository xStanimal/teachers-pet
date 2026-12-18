/* Fester Cloud-Server für alle Lehrkräfte (Beta). Leer lassen = wie bisher URL und Schlüssel im Cloud-Dialog eintragen.
   Der „Publishable/anon“-Schlüssel ist öffentlich (was jemand darf, regelt die Datenbank), der KI-Schlüssel steht nie hier,
   sondern nur als Secret beim KI-Server (supabase/functions/ai). Wird vor allen anderen Skripten geladen. */
const TP_CLOUD = {
  url: 'https://saumzmcxyzbhdomkjgmr.supabase.co',
  key: 'sb_publishable_LaI8O9iqOvYLXYSrh-oDLA_NgCc1408'
};
