# Bilancio mensile

Una piccola web app per tenere traccia di **entrate e spese mese per mese**.
Aggiungi ogni movimento in pochi secondi e controlla il saldo e i grafici per capire dove vanno i soldi.

Funziona da telefono e da computer. Non serve un server né un account: è un sito statico e si pubblica gratis con **GitHub Pages**.

## Cosa fa

- **Aggiungi entrate e spese** con importo, data, categoria e una descrizione facoltativa.
  Le categorie si scelgono con un tocco oppure si scrivono a mano.
- **Riepilogo del mese**: totale entrate, totale spese e saldo, con la percentuale messa da parte
  e il confronto con il mese precedente.
- **Grafico "Entrate e spese"**: confronta gli ultimi 6 mesi. Tocca un mese per aprirlo.
- **Grafico "Dove vanno i soldi"**: le spese del mese divise per categoria, con importo e percentuale.
- **Elenco dei movimenti** del mese, raggruppati per giorno, con filtro, modifica ed eliminazione
  (e un tasto "Annulla" se elimini per sbaglio).
- **Backup**: esporta i dati in un file `.json` e reimportali, oppure esporta in `.csv` da aprire con Excel.
- Tema chiaro e scuro automatico, in base alle impostazioni del dispositivo.

## Privacy: dove finiscono i dati

I movimenti vengono salvati **solo nel browser del dispositivo che usi** (nel `localStorage`).
Non vengono inviati a nessun server, nemmeno a GitHub: chi apre il tuo sito vede l'app vuota, non i tuoi dati.

Di conseguenza:

- telefono e computer hanno dati separati. Per spostarli usa *Esporta backup* su uno e *Importa backup* sull'altro;
- se cancelli i dati di navigazione del browser, perdi anche i movimenti. **Esporta un backup ogni tanto.**

## Pubblicarla su GitHub Pages

### Dal sito di GitHub (senza usare il terminale)

1. Vai su [github.com/new](https://github.com/new) e crea un repository, ad esempio `bilancio-mensile`.
   Lascialo **Public**: GitHub Pages gratuito funziona con i repository pubblici.
2. Nel repository appena creato clicca **Add file → Upload files** e trascina questi file:
   `index.html`, `style.css`, `app.js`, `README.md`. Poi clicca **Commit changes**.
3. Vai su **Settings → Pages**.
   In *Build and deployment* scegli **Source: Deploy from a branch**, poi **Branch: `main`** e cartella **`/ (root)`**, e clicca **Save**.
4. Dopo un minuto circa l'app è online su:
   `https://TUO-NOME-UTENTE.github.io/bilancio-mensile/`

### Dal terminale (con git)

```bash
cd bilancio-mensile
git init
git add .
git commit -m "Prima versione di Bilancio mensile"
git branch -M main
git remote add origin https://github.com/TUO-NOME-UTENTE/bilancio-mensile.git
git push -u origin main
```

Poi attiva GitHub Pages come al punto 3 qui sopra.

## Usarla come un'app sul telefono

Apri il link del sito e aggiungilo alla schermata Home:

- **iPhone (Safari)**: tasto Condividi → *Aggiungi alla schermata Home*;
- **Android (Chrome)**: menu ⋮ → *Aggiungi a schermata Home*.

## Provarla sul computer

Non serve installare nulla: apri `index.html` con un doppio clic e si apre nel browser.

## Struttura del progetto

```
bilancio-mensile/
├── index.html   # struttura della pagina
├── style.css    # aspetto grafico (tema chiaro e scuro)
├── app.js       # logica: movimenti, calcoli, grafici, backup
└── README.md
```

L'app è scritta in HTML, CSS e JavaScript, senza librerie esterne. I grafici sono disegnati in SVG direttamente da `app.js`.

### Personalizzare le categorie

Le categorie proposte all'inizio sono in cima ad `app.js`, nella costante `DEFAULT_CATEGORIES`:
puoi aggiungerne, toglierne o rinominarle. Le categorie che usi più spesso compaiono comunque per prime.
