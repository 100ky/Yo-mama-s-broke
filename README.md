# Yo Mama's Broke

![Snímek ze závodu Yo Mama's Broke](docs/screenshots/race.png)

3D závody hraček po celém bytě, přímo v prohlížeči. Bez instalace, na počítači i na telefonu.

**In English:** Yo Mama's Broke is a 3D toy racing game set in a family home. It runs in the browser on desktop and mobile, with bots, split-screen and online races for up to six players.

[▶ Zahrát si](https://yo-mama-s-broke.vercel.app/)

## Co hra umí

- šest závodníků: autíčko, kačenka, mašinka, robot, morče a králík
- čtyři tratě: Svačina, Akvárium, Obývák a Půda
- jeden závod, šampionát přes všechny tratě, nebo režim Úprava tratě, kde hráči trať mezi koly upravují a hraje se na body
- zbraně z krabiček, třeba pískací kladívko, bublifuk a lepidlo
- hra proti počítači, ve dvou na rozdělené obrazovce nebo online až pro šest hráčů
- klávesnice, gamepad, dotyk i řízení nakláněním telefonu
- dílna s vylepšeními a laky

## Jak je to postavené

| Část                  | Technologie                                              |
| --------------------- | -------------------------------------------------------- |
| 3D vykreslování       | Three.js (WebGL 2)                                       |
| Fyzika                | Rapier                                                   |
| Ovládací prvky a menu | React, Tailwind CSS, Zustand                             |
| Online hra            | WebRTC mezi hráči, místnosti přes Vercel a Upstash Redis |
| Zvuk                  | Howler.js                                                |
| Kvalita               | TypeScript, Vitest, Biome, GitHub Actions                |

Simulace závodu je oddělená od grafiky. Běží v pevném kroku 60× za sekundu a nezávisí na prohlížeči, takže se dá testovat samostatně.

- `src/sim/` — pravidla závodu, fyzika a protivníci
- `src/session/` — místní a síťová hra
- `src/render/` — 3D scéna
- `src/net/` — online spojení
- `src/ui/` — menu a ukazatele
- `api/` — místnosti pro online hru

## Spuštění

Potřebuješ Node.js 22.12 nebo novější.

```bash
npm install
npm run dev
```

Kontrola před odevzdáním (lint, typy, testy a build):

```bash
npm run check
```
