/* Conexión con la base propia de Producción JAMACHI (Supabase).
   Solo lleva la clave PÚBLICA ("anon"/"publishable"): es segura en el navegador porque
   la base solo deja leer y escribir a los miembros autorizados (reglas en supabase/schema.sql). */
window.JAMACHI_CFG = {
  appName: "Producción JAMACHI",
  url: "https://geepozyiqpodbbqkmcbv.supabase.co",
  anonKey: "sb_publishable_8JeWBTZwL7bqxSDmaR74bw_1TmfttUH"
};
