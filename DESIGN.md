# Homestead design rules

The principles come from Mercury's design file in [awesome-design-md](https://github.com/VoltAgent/awesome-design-md).
We also borrowed the page layout from their live demo (demo.mercury.com). The quiet greys and outlined cards follow it too. The accents, fonts and square markers are Homestead's own.

## Layout

- A card is one thing you can open or act on: a pot, a goal, a debt, a list, a to-do. Page sections and number rows are not cards.
- `Section` sits on the page with a thin line above it. Today is the exception: it's a dashboard, so its sections are cards, with the heading above the card, 40px between sections and 24px inside them on desktop. What needs doing comes before what's already happened: To do sits above Activity on phones, and beside the month on wide screens, both the same height, with tabs in To do to keep it short. Activity is a plain full-width table there, not a card. `main` has the `flat` class on every other page.
- Blocks side by side are always 24px apart (`gap-6`), on every page, so columns line up from one row to the next. Only things inside a block sit closer: form fields, table cells, buttons.
- In a `stat-row`, the first `Stat` is the page's one big number and the rest are small beside it. Put the number people came for first.
- Lists of transactions read like a bank statement: date, icon and name, amount, then the quieter details. On phones the details fold under the name.
- Phones use the same menu as the desktop sidebar, sliding in from the button at the top left. Sub-pages are closed there, with an arrow to open them, unless you're on one. The desktop sidebar has the same arrow, and also opens them when you go to the page above. Folded down to icons, it has no arrows. There is no bottom bar. The "Showing" switcher (whose money, to-dos and routine you see) is in there too, and only appears in the top bar when one person is picked.
- On phones a page's buttons stay on one row and swipe if they need to, with the main one first.
- On a computer the budget's four groups each get a thin outlined box with no fill, like Mercury's Money in and Money out, with one line under the column headings. A filled card is still for one thing you can open.
- A checked bill stays where it is, greyed, until the next check-in.
- Budget lines on a computer read as plain text (`quiet-line`). A field shows its box when you point at it, and the whole line does while you type.
- Budget lines on phones, and anywhere under 768px of room, use `PhoneRow`: icon, name over details, amount over status, menu. Same row for a bill, a bill inside a group and a line you typed.
- The top bar on phones is solid, never see-through or blurred, and starts at `--top`. iPhones blur the strip under the clock themselves.
- Tables have a plain heading row over a line, with no filled bar and no card around them.
- Every table sorts by its headings. On phones `PhoneSort` lists what you can sort by instead. A list you arrange yourself (budget lines, accounts) uses `SortableRows`, and sorting it is temporary, with a button back to your order. The grips stay while it's sorted: moving a row then saves what's on screen as your order, with Undo.
- A list that can get long has a `SearchBox` above it. One that never stops growing (Activity) starts with 50 rows and a Show more button.

## Buttons

- One solid accent button per view: the main thing to do there. Everything else is `variant="secondary"` or `"ghost"`.
- Arrows that step through days, months or years are `variant="ghost"`.
- A button repeated on every card is never solid. On an empty page the header has the solid button, so the one in the empty box is secondary.
- A link that looks like a button uses the `button button--primary` classes.

- Menu rows are 36px tall (32px for sub-pages), 44px and 36px on touch screens.
- Buttons are 40px tall with 15px text, 44px on touch screens. `size="sm"` (32px) is for buttons inside cards and rows.

## Text

- Two fonts: Space Grotesk (`--font-display`) for page titles, section headings and big figures, Inter for everything else.
- Two weights, 400 and 500. Size and colour show what matters, not bold.
- Sizes: `text-[11px]` (small notes in tight rows), `text-xs`, `text-sm`, `text-[15px]` (row and card titles), `text-lg`, and 32px page titles.
- Headline amounts use the `figure` class with `<Amount>` or `<Rolling>`, which makes the £ and pence smaller.
- Sentence case everywhere.

## Switchers

- Page sections use HeroUI `Tabs`. Every other pick-one choice uses `FilterTabs`. Don't build another one.

## Colour and surfaces

- One look: near-neutral greys with a very faint violet in them, the same for everyone, and one accent (blue unless you change it). The accents are in `index.css`. To add one, add it there and to `ACCENTS` in `features/settings/Appearance.jsx`.
- Use the theme's colours (`bg-surface`, `bg-default`, `text-muted`), never a fixed grey, so both themes and high contrast work.
- Text needs at least 4.5:1 contrast on the page and on its button, in light and dark.
- Cards are a hair lighter than the page at night and white in the day, with a very thin outline (`--surface-shadow`). No shadows or gradients, except the soft accent light behind the greeting on Today. That is the one flourish, so don't add another. The menu is a touch darker than the page.
- Charts draw with `--accent-chart`: the accent, or a deeper shade where it would be too pale on white.
- The accent is for the solid button, ticks, progress and charts. In the menu, the current page is a soft grey with an accent icon. Green, amber and red only mean good, check and bad.
- Corners: 12px for cards and boxes (`rounded-3xl`), 16px for dialogs, 8px for inputs, menu rows and small boxes (`rounded-2xl`), 10px for switchers. Only buttons, switches, small labels and progress bars are full pills.
- One marker shape everywhere, a slightly rounded square: `swatch` in `index.css`. Legends, owners, transaction icons, ticks, colour pickers, points on a chart, and the two people in the logo. The one circle is a daily habit on Today, because it's a button with an icon in it.

## Amounts

- Wrap a price in a list or on a card in `Pickable`, with a name, so it can be added up. Not totals of the same list.
- Always print amounts with `money()` or `money0()`, so the hide-amounts button covers them.

## Forms and settings

- Settings: the name and a plain sentence on the left, the controls on the right, never wider than 36rem. Stacked on phones. A table goes under its heading instead, at full width.
- Switchers and tabs stay on one row. If they don't fit on a phone they swipe sideways.
- `SettingRow` for anything with a button: name and hint on the left, one small button on the right. Extra fields open underneath.
- Ask is a conversation, not a page of sections: questions in a soft box on the right, answers as plain text under the assistant's name and the logo mark, what was looked up as small links under them, and the box to type in fixed at the bottom. On desktop it's a 380px panel on the right that stays open between pages: the page makes room from 1536px, and below that the panel goes over it. On phones it's a page. Either way it opens from the chat button in the top bar, not the menu.
- `Toggle` for on and off, `FilterTabs` for a few choices, `.picker` on dropdowns and time boxes. No bare browser controls, and no `window.confirm`: use `confirmDelete`.

## Messages
- A short message (toast) for things you may want to undo or can't see happen: deletes, a new week, copied, revoked. Not for adding or editing, where the page already shows it.
- Say what it was: "Deleted Holiday 2027", never "Deleted item". Deletes get Undo.
- Ask "are you sure?" only when a lot goes with it (pots, accounts, bills, goals, lists, a whole month) or it can't be undone. Otherwise Undo is enough.

## Motion

- Motion explains what just happened. Nothing moves on its own, loops or bounces.
- 150–200ms for a press or a colour, 260–320ms for anything that moves or opens. `--glide` for moving and opening, `--settle` for arriving.
- A new page fades up and its sections follow, 40ms apart. Hiding amounts only cross-fades.
- `<Reveal>` for anything that opens under a row, `FilterTabs` for the sliding highlight, `useGlide` for cards that change place, `press` on rows you tap.
- Ticks draw themselves when you tick them, not when the page loads.
- Everything is off for people who ask their device for reduced motion.
