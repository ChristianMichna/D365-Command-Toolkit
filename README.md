# D365 Command Toolkit

A tool for the Power Platform ToolBox (PPTB) to edit, check and publish the buttons in the command bar of Dynamics 365 / Dataverse. It is meant to replace
the Ribbon Workbench: easy to understand, fast to load, and it says "published" only when the change has been found in the environment, the solution and
the app.

The [architecture concept](https://claude.ai/artifact/KXYPHjnY4P8joNmFxtu4sr) (German) holds the plan, the measurements and the decisions.

## State

All 6 steps of the concept are done: a window that reads, explains and edits classic and modern buttons, tries them in the app, publishes safely with a way back,
and takes proposals of an AI.

- solutions and their tables,
- the own buttons, commands, rules and labels of a table, in a fraction of a second,
- the command bar of a form, view or subgrid as the app draws it, in the background; a bar seen before shows at once and is read again,
- the icons of all buttons from the environment itself, as the app shows them: web resources, Microsoft's image files and the characters of its icon font.
  For the font, PPTB asks once whether the tool may load it from `*.dynamics.com`; without it, those icons are marked as missing. The names of
  Microsoft's icons (`src/core/ribbon/microsoftIcons.json`) were read from the app (version 1.4.12756),
- a time limit of 30 seconds for every query,
- each own button as a chain (button, conditions, click), and a preview of the bar for a situation (new, existing or inactive record; number of selected rows)
  with the reason for every missing button. The preview is tested against what the real app showed for a table with one button per kind of rule. What depends on
  the user, a record's values or a script is assumed to be met and marked as such. With a real record picked, the values count (`src/core/records.ts`), and so
  do the rights of any user (`src/core/rights.ts`). A column that is on no form or view has no value in the app, and the condition says so (`src/core/screens.ts`). For a subgrid this is not yet compared with the real
  app,
- a check of the own ribbon, because Dataverse takes most broken ones without an error: every part against Microsoft's schema, and every name it
  points to (commands, rules, places, texts, web resources and the functions in them) against the environment. A function counts as there when a script
  of the ribbon, or one that such a script depends on, contains its name.
- changes to own buttons (`src/core/ribbon/editing.ts`, `placing.ts`): label and tooltips in each language they have, the icon (an SVG web resource, also one uploaded here, or
  one of Microsoft's), the place in the bar, and deleting a button with
  everything only it used. Each change can be undone. What is not published stays as a draft on the user's computer, for each environment and table
  (`src/core/ribbon/drafts.ts`), and the next window goes on with it. Two open windows do not see each other's drafts; the last change wins. The preview
  shows the bar the way the app will have it, which the contract suite compares with a real environment. The bar is ordered by the numbers of the buttons
  (`barOrder.ts`). Where two of Microsoft's buttons leave no number between them, a button goes on to the next free place. The preview cannot show a button
  that comes back because the own one in its place is deleted, unless every table has it,
- editing buttons, menus and menu entries of Microsoft and of installed solutions where they stand: their texts, conditions, click and icon. "Edit" makes an own
  version (`src/core/ribbon/movingOriginals.ts`) that takes the place of the original. A command of Microsoft becomes an own one with the first change of a
  condition or a click (`withCommandChanged`), for this button only. It is written from what the app tells, so a command the app does not tell everything about
  cannot change,
- moving them. The ribbon hides the original and
  writes the button once more, with the same id and everything the app tells about it, so its conditions and its click stay the ones of Microsoft. Later changes of
  Microsoft to it no longer arrive, which the window says, and the original can come back at any time. Modern commands of others, the buttons at the very top
  and menus with an entry the app does not describe cannot move. An entry of a moved menu that is
  hidden and published only comes back with the original of the menu,
- new buttons (`src/core/ribbon/commandEditing.ts`): label, the script function a click calls and what it gets (`parameters.ts`: values the app fills in and fixed ones, in any order), and conditions taken over from other
  buttons of the same bar. A command other buttons run too is copied first, so they keep theirs. The functions to pick from are read from the script itself
  (`src/core/scriptFunctions.ts`). The ones it declares at the top with `const`, `let` or `class` are left out, because the app does not find them. A name can
  also be typed. Experts can let a click do several things and open addresses. The app starts them in their order and waits for none, and all addresses open in
  the same new window.
- texts in several languages (`src/core/languages.ts`): where the environment has more than one, experts choose the language they write in. A text without
  a language shows in all of them until somebody changes it in one. The window warns where a text is missing, because the app falls back to no other
  language for a button of the ribbon and shows a technical name,
- conditions (`src/core/ribbon/conditionEditing.ts`): a new one asks for the state of the form, the value of a column, the number of selected rows, a privilege or a function of the user, and the tool picks
  the rule for it. Changing one that other buttons have too is only for this button, unless the user says otherwise. Rules of Microsoft never change.
  Experts can ask for the opposite, and for one of several conditions (`OrRule`). The tool picks the type of rule that the schema allows for all of them,
- settings (`src/app/settingsStore.ts`): what only experts need stays out of the window until the user switches it on, one by one or all of it. The choice is
  kept on the user's computer and never changes a ribbon,
- menus (flyouts): a new one takes in buttons of the bar and gets new entries, which change places, go back into the bar and are deleted like any button.
  Menus of Microsoft take own entries too. A menu opens in the preview. Buttons can be dragged there, inside the bar and in and out of an open menu. The app shows no menu without entries, sorts the entries written inside a menu by
  their order and those added from outside by their number, and hides a menu for selected rows when nothing in it is made for them. The contract suite
  compares all of this with the real app,
- a table the solution lacks can be added to it: only the table with its ribbon, without columns, forms and views (`addTable` in `solutions.ts`). It counts as
  added once Dataverse lists it as a part of the solution,
- the changes before a publish (`changeGroups.ts`, `ribbonDiff.ts`): by button and in words, and line by line in the XML, side by side or inline. Every
  changed part is in there exactly once,
- the publish itself (`src/app/publishStore.ts`): every step with its time, then what was found in the environment, the solution and the app, and the way
  back to the state before as a new draft. The user can go on working meanwhile. When somebody else has published since, the window shows what they have
  changed. The own changes can go on top unless both have changed the same part in different ways. Nothing is sent either when PPTB is connected with another environment by now.

Publishing (`src/core/ribbon/publish.ts`) sends nothing when the check finds an error, when the table is not
part of the solution, or when somebody else has published since. Otherwise it imports a tiny helper solution (`cmdkit_transport`) with nothing but the ribbon of the table, publishes the table, and
imports the bare table once more, because the app keeps its old copy of the ribbon until then. On the CDX test environment this takes 30 to 60 seconds, depending on how soon all servers show the new state.
Modern commands go first, all of them in one transaction (`src/core/ribbon/modernRequests.ts`): Dataverse takes every change or none. The app has them at once, so when nothing
else has changed the ribbon is not imported, and the publish takes about 10 seconds with its proof. Each is proven in the rows, in the solution and in the data of the app.
When a text loses a language it takes about 20 more: an import never removes a language, so the text has to go first and come back. The buttons carry it as
plain words meanwhile.

"Published" is only said when the ribbon tables hold exactly the draft and the data the app draws from holds every change. When something is not found,
the parts are named, and it is no success. The servers of Dataverse take a new state up one after the other, so only two looks in a row count, each with six answers of the app that agree. Some changes cannot show in the data of the app, such as a rule nobody uses, another language, or a button
with one of Microsoft's rules `Mscrm.HideOnModern` and `Mscrm.HideOnCommandBar` or without a command. They are named too, as "not visible". Something deleted counts as arrived when the app does not have it, and as "not visible" when the ribbon for all tables has the same. Publishing a
ribbon again without any change proves nothing new, so it ends as "not visible" at best.
Every proof looks at all own parts, not only the changed ones: an old form of any of them, or an own button that was there before and is gone, counts as
missing too. An own button the app did not show before either is named as "not visible", and so is a hidden one
it has always shown. The exception is an entry of a menu that has been replaced: it is named with the first two publishes only.

"See it in the app" after a publish opens the list of the table in the browser of the connection (`src/core/openApp.ts`). A used browser keeps showing the old bar:
on CDX it was still there after two reloads. Only without both the service worker and the local storage of the app is the new one there at once. So
the tool offers to bring a small page into the environment (`src/helper`), which empties the store of the app in this browser and then opens the app.
It comes as a managed solution of its own (`cmdkit_open`), only into environments of the stage "Dev" and only after the user has agreed. The settings list
both solutions of the tool and remove them again; the published buttons stay. The page takes nothing from its address but ids, the name of a table, and for a trial run a label and the names of functions, which it only looks up and shows as text,
so nobody can use it to lead a user elsewhere or to run code.

The trial run (a feature the user switches on) uses the same page: it runs the real app inside itself and shows beside it what a button does when the user
clicks it there. It tries what is published, not the draft. Nothing is saved. Every window of the app is guarded before its first script runs
(`src/helper/guard.ts`): requests that only read go through, everything else gets a made-up answer. That covers `fetch`, `XMLHttpRequest`, batches,
beacons, forms, workers, sockets and frames. A content security policy in every window keeps the app from loading anew without the guard, and all other
pages from loading inside the app. So an HTML web resource on a form or in a dialog stays empty, and the log names it. This holds against scripts that save the
usual ways, not against one that is made to get past it. Two things the guard cannot stop: a plug-in that writes when something is read, and an address
outside of Dataverse that does something when it is only asked (`GET`). When a script asks one by `fetch` or `XMLHttpRequest`, the log names it as
"sent for real". The old interface (SOAP) sends its reads like writes, so they are blocked as well. Links open no new tab, but the
menu of the browser still can, and the app in there is not guarded. Pictures and scripts from other addresses load without a word. The app runs in a frame here, so a script that looks for anything
but `Xrm` in the topmost window (`top.document`, `top.$`) does not find it and fails.

Before anything is sent, the current state and the draft go into the history of the table (`src/core/ribbon/history.ts`), which stays on the user's
computer: the original from before the first change on this computer for good, and the newest hundred versions. The window names each by what it has
changed, shows how the bar looks with it and what going back would change, and hands it over as a file. Any of them can be published again, through the same
checks. The history also remembers what was not found in the app, so a later publish is no success either as long as that is missing.

- Publishing a table also publishes its other open changes, e.g. of forms.
- A publish that breaks off after the import leaves the draft in the environment, unpublished. It goes live with the next publish of the table, by
  whomever. Publishing the same draft again finishes it. Until then an import of another state can fail with "The component that you are trying to update
  has been deleted".

The window opens in German on a German system and in English everywhere else, until the tool has settings.

Buttons and menu entries of Microsoft can be hidden for everybody and shown again. The app has no data about a hidden button, so its name and icon come from
the bar of `contact` (for `contact` itself, of `account`), which has the same standard buttons. Two kinds of hidden buttons are listed by name only: those the
other table does not have, and those somebody has changed there. So are other changes without an own button, such as replaced commands of Microsoft.

They can also get another icon, and their own one back (`src/core/ribbon/restyling.ts`). For that the ribbon writes the button once more in its place, with
everything else as the app has it. A menu keeps its icon: the app would no longer fill a copy of it. Some entries for Excel have the same id in the view and
in the subgrid. A ribbon only reaches the one of the view, so the one of the subgrid can neither change nor move nor be hidden by itself.

A new button or menu is a modern one. One of the ribbon is there for users who switch it on in the settings, and in the extension for VS Code, which cannot
send modern ones. What exists can always be changed, whatever the settings say. An entry is of the kind of its menu.

Modern commands stand among the other buttons, marked as such (`src/core/ribbon/modernCommands.ts`). Dataverse keeps each as a row of its own, and the tool
reads those rows as if the ribbon had them, so everything that works for a button of the ribbon works for an own modern one too. What is different:

- A modern button calls one function. Several functions, or an address, are for buttons of the ribbon only.
- A Power Fx formula is named but not explained. A function can take its place, and the formula that decides whether the button appears can be taken away.
- Buttons of both kinds cannot stand in the same menu, and a modern one cannot stand in a group somebody has made in the ribbon.
- Which app shows it, and in which bar it stands, can only be chosen for a new one. The app shows an entry of a menu only where it shows the menu, so the menu
  of one app takes no button that is only for another one.
- A new one in the bar of a subgrid does not show in the lists on the "Related" tab, where one of the ribbon does.
- A group inside of a menu can have conditions of its own. The tool keeps them but does not show them.
- Where a language has no text, the app shows the one of the language the environment was made in, so the tool shows that one too
  (`src/core/ribbon/modernTexts.ts`). This is from the documentation of Dataverse, because the test environment has only one language.
  Without the feature for languages, a user of another language than that one only changes the text in their own. A tooltip that somebody empties goes away
  in every language. That is from the documentation, too: a publish only looks at the languages of texts that are there.
- What a function gets stays word for word as it is stored when the tool cannot read it.
- The data of the app does not tell what a formula says. When a formula is new, such as that of a button that is brought back, the publish says so.
- Those of installed solutions, and those for all tables, are shown and explained, but do not change.

A condition only one kind has can be taken over by the other: the button then gets a copy.

Not included yet: the "related" variant of a subgrid,
and in the changes the texts of own buttons that point to a text of Microsoft (`$Resources:…`), which show as they are stored there. The history and the page
before publishing call a button by the first text of its label, whatever language that is in.

## For AI agents

PPTB offers the tool to an AI through its MCP server (`pptb.config.json`). The AI calls it without a window (`src/headless.ts`, built to `dist/headless.cjs`)
and gets plain data, never XML. It can read the buttons, have a plan checked, and propose it to the user:

- `{ "action": "read" }` lists the solutions, and with `"solution"` the tables of one,
- `{ "action": "read", "table": "account", "bar": "form" }` names the own buttons with their texts, icons, conditions and what a click does, all
  buttons of the bar in its order with the modern commands marked, and for the whole table the hidden buttons, other changes such as an own version of a command of Microsoft, and what is
  wrong with the ribbon. All of it as the user has it in the window: `draft` names what they have not published yet, and `"published": true` leaves that out.
  `version` names the state of the ribbon with this draft and changes with it. What the ribbon for all tables or an installed solution hides or changes is
  not included,
- `{ "action": "check", "solution": "…", "table": "account", "bar": "form", "version": "…", "changes": [ … ] }` makes the changes of a plan one after the other on a
  copy, with the same steps and checks as the window. The answer is the ribbon and its bar as they would be, or everything that is wrong with the plan. A
  plan for another `version` than the current one is refused. `pptb.config.json` describes every change, such as
  `{ "do": "hide", "button": "Mscrm.Form.account.Delete" }`,
- `{ "action": "propose", …, "summary": "…" }` with the rest as for `check` leaves a plan without mistakes for the user and answers at once. The open window, or
  the next one, offers it: the changed buttons, the bar now and then, and every change with a box to leave it out. What the user accepts goes into their draft
  as one step they can undo. A plan the ribbon or the draft has outrun can only be discarded. `proposal` in the answer of `read` tells what became of it. Each
  table has one proposal at a time, kept in the settings PPTB has for the tool (`src/core/agent/proposals.ts`).

Nothing the AI can call writes to an environment or to the draft (`src/core/agent/`). The log of PPTB gets the name of the action and how it ended, nothing from the input.

## Share it with your team (private marketplace)

The ToolBox desktop app can read a private marketplace, so a team installs the tool without the public marketplace. Everyone adds the source once:
Settings, Marketplace, Add private source, with the address `https://<worker>.<account>.workers.dev/<key>/registry.json`. Then the tool shows up in the Tools
Marketplace, and new versions appear as an update badge. The VS Code extension of the ToolBox only knows the public marketplace.

The files are on Cloudflare (Workers static assets, free plan). Cloudflare builds every push to `main` itself and puts the result online (`wrangler.jsonc`,
`scripts/marketplace.mjs`), so there is nothing to release by hand. It does not wait for the checks on GitHub: merge only when they are green, because a merge
reaches the team. The last number of the version is the time of the commit, so each merge is an update. To go from 0.1 to 0.2, change `version` in
`package.json`.

The ToolBox cannot sign in to a private marketplace. Whoever knows the address can read the files, so the key in it is a secret of the team and is not in this
repository. With a new key (the variable `MARKETPLACE_KEY` at Cloudflare, then a new build) the old address stops working.

Set up once, in the [Cloudflare dashboard](https://dash.cloudflare.com):

1. Workers & Pages, Create, import a repository, and pick this one. Cloudflare asks for access to GitHub; this repository is enough.
2. Keep the name `d365-command-toolkit` and the deploy command `npx wrangler deploy`. The build command can stay empty.
3. Add the build variable `MARKETPLACE_KEY` with at least 32 random letters and digits, as a secret.
4. Deploy. Then switch off the builds for other branches in the settings of the worker.

## Development

Needs Node 22.13 or newer.

| Task                                         | Command                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------ |
| Everything CI runs, except the audit         | `npm run check`                                                          |
| Window with demo data in the browser         | `npm run dev`                                                            |
| The same with the real icons                 | `DATAVERSE_URL=https://org.crm4.dynamics.com npm run dev`                |
| Build for PPTB (`dist`)                      | `npm run build`                                                          |
| Tests                                        | `npm test`, `npm run test:watch`                                         |
| The same contract against a real environment | `DATAVERSE_URL=https://org.crm4.dynamics.com npm run test:contract:live` |
| Format                                       | `npm run format`                                                         |

The demo data is a recording of the lab table on the CDX test environment, with a few pictures added. It is not part of the build.

The live contract only reads, unless `DATAVERSE_PUBLISH=1` is set: then it also publishes changed buttons of the lab table and puts it back. It uploads a picture and deletes it again (`cmdkit_/icons/Prufung_strasse_1-a.svg`), and does the same with an empty solution (`cmdkit_test` and a number). It also removes both solutions of the tool, and installs the helper page (`cmdkit_open`) again, which stays. It prints a device code to confirm in a browser and keeps the refresh token in the temp folder of the machine (owner-only).
The environment must hold the lab table `cmdkit_lab` in a solution of the same name, which is the case on the CDX test environment. Behind a proxy set
`NODE_USE_ENV_PROXY=1`.
