# Werkafspraken voor Woordjespot

## Bij elke aanpassing aan de app
1. Werk in deze repository en test de logica.
2. **Werk de uitleg-wizard bij** als de wijziging iets verandert aan wat gebruikers zien of hoe het werkt
   (punten, bonussen, nakijken, oefenvormen, schermen, knoppen, namen van menu's, codes, prijzen, instellingen).
   - De wizard staat in `app.js` onder "uitleg-wizard (rondleiding)": `tourSteps("kid")` voor kinderen, `tourSteps("parent")` voor ouders.
   - Pas de tekst (`d`), de titel (`t`) en het voorbeeldscherm (`v`) aan, of voeg een stap toe als er een nieuwe functie bij komt.
   - Getallen in de uitleg moeten kloppen met de code (bijv. `BASE` voor punten, `award()` voor bonussen, `check()` voor nakijken).
   - Gebruik in voorbeelden neutrale namen (zoals "Sam"), geen echte namen van kinderen.
   - Moet iedereen de nieuwe uitleg zien? Verhoog dan de sleutel in `TOUR_SEEN` (bijv. `"wp-tour2-"`), dan opent de wizard op elke telefoon opnieuw.
   - Noem in je samenvatting aan Noud wat er in de wizard is veranderd (of waarom dat niet nodig was).
3. Verhoog het versienummer `?v=` in `index.html` en `sw.js` (en de cache-naam in `sw.js`).
4. Push naar `main`.
5. Databasewijzigingen: aanpassen in `supabase/schema.sql` (herhaald te draaien) en de SQL aan Noud geven om in Supabase → SQL Editor te plakken.
