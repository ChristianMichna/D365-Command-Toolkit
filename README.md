# D365 Command Toolkit

A tool for the Power Platform ToolBox (PPTB) to edit, check and publish the classic ribbon buttons of Dynamics 365 / Dataverse. It is meant to replace
the Ribbon Workbench: easy to understand, fast to load, and it says "published" only when the change has been found in the environment, the solution and
the app.

The [architecture concept](https://claude.ai/artifact/KXYPHjnY4P8joNmFxtu4sr) (German) holds the plan, the measurements and the decisions.

## State

Step 1 of 6 is done: a window that reads and explains, without changing anything. Of step 2, safe publishing, the
check is in the window; the way to publish is built and tested, but not in the window yet.

- solutions and their tables,
- the own buttons, commands, rules and labels of a table, in a fraction of a second,
- the command bar of a form, view or subgrid as the app draws it, in the background; a bar seen before shows at once and is read again,
- the icons of all buttons from the environment itself, as the app shows them: web resources, Microsoft's image files and the characters of its icon font.
  For the font, PPTB asks once whether the tool may load it from `*.dynamics.com`; without it, those icons are marked as missing. The names of
  Microsoft's icons (`src/core/ribbon/microsoftIcons.json`) were read from the app (version 1.4.12756),
- a time limit of 30 seconds for every query,
- each own button as a chain (button, conditions, click), and a preview of the bar for a situation (new, existing or inactive record; number of selected
  rows) with the reason for every missing button. The preview is tested against what the real app showed for a table with one button per kind of rule. What
  depends on the user, a record's values or a script is assumed to be met and marked as such. For a subgrid and for own buttons inside a menu this is not yet compared with the real app,
- a check of the own ribbon, because Dataverse takes most broken ones without an error: every part against Microsoft's schema, and every name it
  points to (commands, rules, places, texts, web resources and the functions in them) against the environment. A function counts as there when a script
  of the ribbon, or one that such a script depends on, contains its name.

Publishing (`src/core/ribbon/publish.ts`) imports a tiny helper solution (`cmdkit_transport`) with nothing but the ribbon of the table, publishes the
table, and imports the bare table once more, because the app keeps its old copy of the ribbon until then. "Published" is only said after three proofs: the
ribbon tables hold exactly the draft, the table is part of the solution, and the data the app draws from holds every change. It sends nothing when the
check finds an error or when somebody else has published since. On the CDX test environment a publish takes 20 to 30 seconds. Publishing a table also
publishes its other open changes, e.g. of forms.

The window opens in German on a German system and in English everywhere else, until the tool has settings.

Changes without an own button, such as hidden or replaced buttons of Microsoft, are listed by name only.

Not included yet: chains for the entries of an own menu (the menu names them), modern commands, writing of any kind, the "related" variant of a subgrid,
and the texts of own buttons that point to a text of Microsoft (`$Resources:…`), which show as they are stored. A label with texts in several
languages shows its first one.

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

The demo data is a recording of the lab table on the CDX test environment. It is not part of the build.

The live contract only reads, unless `DATAVERSE_PUBLISH=1` is set: then it also publishes changed buttons of the lab table and puts everything back. It prints a device code to confirm in a browser and keeps the refresh token in the temp folder of the machine (owner-only).
The environment must hold the lab table `cmdkit_lab` in a solution of the same name, which is the case on the CDX test environment. Behind a proxy set
`NODE_USE_ENV_PROXY=1`.
