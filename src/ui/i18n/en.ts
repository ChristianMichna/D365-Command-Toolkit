import type { Added } from "../../core/added";
import type { ClosablePanel, PanelName } from "../../app/layoutStore";
import type { Feature } from "../../app/settingsStore";
import type { FilledIn, Fixed } from "../../core/ribbon/parameters";
import type { SingleDemand } from "../../core/ribbon/conditionEditing";
import type { Problem } from "../../core/errors";
import type { PublishStep } from "../../core/ribbon/publish";
import type { Check, Condition } from "../../core/ribbon/conditions";
import type { TextAttribute } from "../../core/ribbon/editing";
import type { BarLocation } from "../../core/ribbon/location";
import type { Reference } from "../../core/ribbon/references";
import type { Situation } from "../../core/ribbon/preview";
import type { HeaderButton } from "../../core/ribbon/icon";

type AppQuestion = Extract<Check, { kind: "app" }>["asks"];
type RecordState = Extract<Situation, { location: "form" }>["record"];
type Named = Record<string, string>;

export interface Messages {
    /** For what the browser can say itself, such as the names of languages. */
    locale: string;
    start: {
        title: string;
        solutions: string;
        findSolution: string;
        tables: string;
        findTable: string;
        pickSolution: string;
        noTables: string;
        place: string;
        placeHint: string;
        pickTable: string;
        /** The entry above the tables for the bar at the very top. */
        wholeApp: { name: string; hint: string };
    };
    addTable: {
        open: string;
        title: string;
        search: string;
        hint: string;
        none: string;
        add: string;
        adding: string;
        failed: (table: string) => string;
        back: string;
    };
    pickList: { nothingFound: string; more: (count: number) => string };
    header: { changeTable: string };
    settings: {
        open: string;
        title: string;
        hint: string;
        simple: { name: string; hint: string };
        expert: { name: string; hint: string };
        active: string;
        groups: Record<"daily" | "rare", string>;
        /** The term is the word of the ribbon for it. */
        features: Record<Feature, { name: string; hint: string; term: string }>;
        done: string;
        notKept: string;
    };
    /** What the tool itself has brought into the environment. */
    added: {
        title: (environment: string) => string;
        none: string;
        kinds: Record<Added["what"], { name: string; hint: string }>;
        remove: (name: string) => string;
        removeShort: string;
        removing: string;
        takesTime: string;
    };
    places: Record<BarLocation, { name: string; hint: string }>;
    list: {
        place: string;
        own: string;
        ownCount: (count: number) => string;
        none: string;
        add: string;
        addMenu: string;
        kindsToAdd: Record<"modern" | "classic", { name: string; hint: string }>;
        /** Marks a button that opens a menu. */
        menu: string;
        /** Marks a button that is not published yet. */
        isNew: string;
        /** At a button of Microsoft this ribbon has moved. */
        ofMicrosoft: string;
        modern: string;
        elsewhere: string;
        forAllTables: string;
        changes: string;
        withoutButton: (count: number) => string;
        kinds: Named;
        others: string;
        atTop: { title: string; hint: string };
        hiddenToo: (count: number) => string;
        /** Marks a button that is hidden for everybody. */
        off: string;
    };
    /** How the user arranges the window. */
    layout: {
        resize: string;
        sizeOf: Record<PanelName, string>;
        hide: Record<ClosablePanel, string>;
        show: Record<ClosablePanel, string>;
        keys: Record<ClosablePanel, string>;
    };
    chain: {
        button: string;
        appearsWhen: string;
        onClick: string;
        onlySelected: string;
        undo: string;
        removeAction: string;
        /** Names the key that does the same. */
        withKey: (text: string) => string;
        visible: string;
        hidden: string;
        inMenu: (label: string) => string;
        notInBar: string;
        isOff: string;
        barLoading: string;
        unknown: string;
        needsBar: string;
        notInBarBrief: string;
        needsUnknown: string;
        opensMenu: string;
        entries: (count: number) => string;
        /** For a menu whose entries the app looks up itself. */
        filledByApp: string;
        /** Marks a menu that comes from Microsoft or an installed solution. */
        otherMenu: string;
        otherMenuHint: string;
        otherEntries: string;
        hiddenForAll: string;
        addFirst: string;
        addEntry: string;
        addInto: (menu: string) => string;
        newEntry: string;
        emptyMenu: string;
        takeInTitle: string;
        takeInHint: string;
        takeIn: string;
        addTo: string;
        noConditions: string;
        menuWithoutConditions: string;
        onlyWithoutSelection: string;
        allMet: string;
        met: (met: number, all: number) => string;
        noAction: string;
        incomplete: string;
        whatHappens: string;
        pickAction: string;
        addCondition: string;
        takeOver: string;
        foreignCommand: string;
        empty: string;
    };
    conditionPicker: {
        kicker: (button: string) => string;
        title: string;
        new: string;
        kinds: Record<SingleDemand["kind"], { title: string; hint: string }>;
        allMustHold: string;
        allMustHoldSimple: string;
        hint: string;
        own: string;
        microsofts: string;
        usedBy: (count: number) => string;
    };
    conditionEditor: {
        rows: string;
        minimum: string;
        maximum: string;
        noMaximum: string;
        mayDo: string;
        column: string;
        findColumn: string;
        otherColumn: string;
        value: string;
        add: string;
        /** What counts while the app does not know the value, or the function gives no answer. */
        noAnswer: Record<"value" | "javascript" | "opposite", { title: string; met: string; notMet: string }>;
        met: string;
        notMet: string;
        opposite: string;
        mustHold: string;
        mustNotHold: string;
        /** For somebody who has not switched on the feature. */
        combineHint: string;
        orElse: string;
        orElseHint: string;
        orElseHintSome: string;
        removeAlternative: (text: string) => string;
        followsLater: string;
        /** Which buttons a change is for. */
        goesFor: string;
        onlyThis: string;
        all: (count: number) => string;
    };
    /** Buttons that switch a feature for experts on. */
    switchOn: Record<"languages" | "combining" | "actions", string>;
    /** What a click does. */
    actionPicker: {
        kicker: (button: string) => string;
        title: string;
        kind: string;
        kinds: Record<"javascript" | "url", string>;
        inTurn: string;
        inTurnHint: string;
        sameWindow: string;
        earlier: (position: number, name: string) => string;
        remove: (position: number, name: string) => string;
        add: string;
        address: string;
        addressHint: string;
        noAddress: string;
        other: (name: string) => string;
        moreHint: string;
        modernHint: string;
        formula: string;
        forExperts: string;
    };
    functionPicker: {
        file: string;
        findFile: string;
        otherFile: string;
        functionName: string;
        noneFound: string;
        typeName: string;
    };
    /** What a function gets. */
    parameters: {
        title: string;
        nothing: string;
        unread: string;
        add: string;
        which: string;
        find: string;
        ownHint: string;
        own: Record<Fixed, string>;
        yesNo: Record<"true" | "false", string>;
        earlier: (position: number, name: string) => string;
        remove: (position: number, name: string) => string;
        filledIn: Record<FilledIn, string>;
    };
    iconPicker: {
        icon: string;
        change: string;
        title: string;
        source: string;
        sources: Record<"webResources" | "microsoft", string>;
        find: string;
        icons: string;
        /** Why a search may find nothing. */
        hints: Record<"webResources" | "microsoft", string>;
        none: string;
        noneHint: string;
        /** The own icon of a button of Microsoft. */
        original: string;
        upload: string;
        uploading: string;
        uploadFailed: (file: string, button: string) => string;
        understood: string;
        uploadHint: (solution: string) => string;
    };
    conditionGroups: Record<Condition["type"], { title: string; term: string; hint: string }>;
    preview: {
        title: string;
        hint: string;
        /** For the bar at the very top, where the app shows no labels. */
        hintAtTop: string;
        /** What stands at the very top beside the own buttons, as the app calls it. */
        atTop: { appName: string; buttons: Record<HeaderButton, string> };
        situation: string;
        bar: string;
        records: Record<RecordState, string>;
        rows: (count: number) => string;
        realRecord: string;
        recordHint: string;
        /** Null for the user of the tool. */
        seenBy: (name: string | null) => string;
        seenByHint: string;
        findUser: string;
        me: string;
        rightsFailed: string;
        record: (name: string) => string;
        withoutRecord: string;
        findRecord: string;
        /** `selected` is the label of the selected button when it is one of them. */
        more: (count: number, selected: string | null) => string;
        less: string;
        notVisible: string;
        nothingHidden: string;
        menu: (label: string) => string;
        noOptions: string;
        hiddenOthers: (count: number) => string;
    };
    details: {
        title: string;
        close: string;
        otherButton: string;
        modernButton: string;
        shownIn: string;
        inEveryApp: string;
        inOneApp: (app: string) => string;
        shownInHint: string;
        notOnRelatedTab: string;
        everyApp: string;
        onlyInApp: (app: string) => string;
        modernHint: string;
        formula: string;
        formulaHint: string;
        isOffHint: string;
        switchOn: string;
        onlyOwnLanguage: string;
        hiddenForAll: string;
        hide: string;
        later: string;
        elsewhere: (place: string) => string;
        cannotMove: string;
        customize: string;
        /** Before the user edits or moves a button of Microsoft. */
        customizeHint: string;
        /** At a button of Microsoft this ribbon has an own version of. */
        ownVersion: string;
        /** At an entry that has to stay in its menu. */
        bound: (place: string) => string;
        /** At something hidden that cannot be shown again on its own. */
        waits: string;
        restore: string;
        /** At an entry of an own version of a menu, when nobody knows how Microsoft has written it. */
        backToMenu: string;
        keepsChanges: string;
        showAgain: string;
        hideThis: (label: string) => string;
        showThisAgain: (label: string) => string;
        conditionOf: (button: string) => string;
        assume: string;
        yes: string;
        no: string;
        assumeHint: string;
        recordHint: string;
        /** Null for the user of the tool. */
        may: (name: string | null) => string;
        mayNot: (name: string | null) => string;
        columnNowhere: Record<"form" | "view", (column: string) => string>;
        columnMissing: Record<"form" | "view", (column: string, names: string) => string>;
        unexplainedHint: string;
        removeCondition: string;
        sharedWith: (buttons: string) => string;
        id: string;
        sequence: string;
        technicalNamesHint: string;
        /** For a condition that a feature of the settings can change. */
        forExperts: string;
        command: string;
        library: string;
        functionName: string;
        address: string;
        notInBarHint: string;
        hiddenBecause: string;
        ignoresSelectionHint: string;
        visibleNow: string;
        allConditions: string;
        texts: Record<TextAttribute, string>;
        language: string;
        /** @param language The one that lacks the text. */
        noText: (language: string) => string;
        oneLanguage: string;
        /** Under a text that is the same for everybody. */
        everyLanguage: string;
        /** The same, where it cannot begin to differ. */
        alwaysEveryLanguage: string;
        languageHint: string;
        /** Under the label. */
        sameTooltip: string;
        moreLanguages: (languages: string) => string;
        inLanguage: (field: string, language: string) => string;
        place: string;
        placeAfter: (position: number, before: string) => string;
        placeFirst: string;
        firstAtTop: string;
        toTheLeft: string;
        toTheRight: string;
        delete: string;
        menu: string;
        entryOf: (menu: string) => string;
        placeInMenu: string;
        placeOf: (position: number, count: number) => string;
        up: string;
        down: string;
        toBar: string;
        deleteMenu: string;
        deleteEntry: string;
        done: string;
        replacesHint: string;
    };
    reasons: { unmet: (condition: string) => string; ignoresSelection: string; menu: (label: string) => string; emptyMenu: string; hiddenForAll: string };
    /** The changes nobody has published yet. */
    drafts: {
        title: string;
        restored: (when: string) => string;
        /** Others have published something that contradicts it. */
        isBehind: string;
        goOnWithout: string;
        notKept: string;
        noEnvironment: string;
    };
    /** What an AI proposes. */
    proposal: {
        title: string;
        buildsOn: string;
        environment: string;
        draft: (changes: number) => string;
        outdates: string;
        safety: string;
        failed: string;
        now: string;
        then: string;
        noBar: string;
        /** Buttons that come back may be missing in the preview. */
        gaps: string;
        marks: Record<"new" | "changed", string>;
        pick: string;
        /** A change that needs one the user does not want. */
        blocked: string;
        /** A change that is so already without one the user does not want. */
        idle: string;
        accept: (count: number) => string;
        acceptHint: string;
        taking: string;
        compare: string;
        discard: string;
        later: string;
    };
    findings: {
        count: (count: number) => string;
        checking: string;
        failed: string;
        missing: Record<Reference["what"], (id: string) => string>;
        duplicate: (id: string) => string;
        tooEarly: (place: string, sequence: number) => string;
        neededByTables: string;
        unknownElement: (element: string, parent: string) => string;
        arrangement: (element: string) => string;
        unknownAttribute: (element: string, attribute: string) => string;
        missingAttribute: (element: string, attribute: string) => string;
        badValue: (element: string, attribute: string, value: string) => string;
        strayText: (element: string) => string;
    };
    changes: {
        count: (count: number) => string;
        none: string;
        inDoubt: string;
        added: string;
        addedInEveryApp: string;
        addedInApp: (app: string) => string;
        inEveryApp: string;
        onlyInApp: (app: string) => string;
        deleted: string;
        changed: string;
        moved: string;
        version: string;
        command: string;
        icon: string;
        originalIcon: string;
        entryOrder: string;
        hidden: string;
        original: string;
        shownAgain: string;
        text: (field: string, before: string, after: string) => string;
        conditionAdded: (condition: string) => string;
        conditionRemoved: (condition: string) => string;
        conditionChanged: (condition: string) => string;
        calls: (call: string) => string;
        onlyInXml: string;
        discard: string;
        view: string;
        sideBySide: string;
        inline: string;
        inEnvironment: string;
        draft: string;
    };
    history: {
        open: string;
        of: (table: string) => string;
        none: string;
        failed: string;
        original: string;
        neverDeleted: string;
        found: string;
        /** For a state of the environment that is not in the history yet. */
        now: string;
        notKept: string;
        same: string;
        changed: (first: string, others: number) => string;
        /** For a state nobody knows the changes of any more. */
        unknown: string;
        unpublished: (changes: string) => string;
        unconfirmed: string;
        onlySent: string;
        unreadable: string;
        lacksModern: string;
        inEnvironment: string;
        state: (number: number) => string;
        /** @param time ISO 8601. */
        when: (time: string) => string;
        export: string;
        notExported: string;
        bar: (place: string) => string;
        appBehind: string;
        effects: string;
        returns: string;
        goes: string;
        changes: string;
        dropped: string;
        openChanges: (count: number) => string;
        undoHint: string;
        rest: string;
        asXml: string;
        sameWay: string;
        currentHint: string;
        unconfirmedHint: string;
        busy: string;
        repeat: string;
        openAsDraft: string;
        goBack: string;
    };
    publish: {
        open: string;
        running: string;
        seeResult: string;
        checked: string;
        checks: { schema: string; references: string; ids: string };
        problems: string;
        unfinished: (button: string, what: string) => string;
        safety: string;
        safetyHint: string;
        back: string;
        noEnvironment: string;
        send: (environment: string) => string;
        title: (environment: string) => string;
        seconds: (milliseconds: number) => string;
        since: (time: string) => string;
        steps: Record<PublishStep, { running: string; done: string; hint: string }>;
        /** In place of the others where there is no table. */
        ofWholeApp: { safetyHint: string; publish: { running: string; done: string; hint: string } };
        background: string;
        places: { environment: string; solution: string; app: string };
        verdicts: Record<
            "proven" | "notVisible" | "ownLanguage" | "notAllInSolution" | "missing" | "notInEnvironment" | "notRead",
            { title: (time: string) => string; hint: string }
        >;
        inEnvironment: string;
        notInEnvironment: string;
        inSolution: (table: string, solution: string) => string;
        partsNotInSolution: string;
        inApp: string;
        notInApp: string;
        notVisible: string;
        onlyOwnLanguage: string;
        isRepeat: string;
        notRead: string;
        failed: { title: string; before: string; after: string; stored: string };
        blocked: { title: string; hint: string };
        notInSolution: { title: string; hint: (table: string, solution: string) => string; add: string };
        otherEnvironment: { title: string; hint: string };
        conflict: {
            title: string;
            hint: string;
            overlap: string;
            arrived: (names: string[]) => string;
            before: string;
            after: string;
            keep: string;
            drop: string;
        };
        othersHint: string;
        retry: string;
        goBack: string;
        goOn: string;
    };
    /** The real click in the real app, without saving. */
    trial: {
        open: string;
        title: string;
        start: string;
        starting: string;
        hint: string;
        withoutDraft: string;
        /** The preview goes by the rights of `user`, the real app cannot. */
        ownRights: (user: string) => string;
        publishFirst: string;
        notInItsApp: (app: string) => string;
        onlyDev: string;
        page: string;
    };
    openApp: {
        open: string;
        opening: string;
        where: (table: string) => string;
        whereAtTop: string;
        failed: string;
        noApp: string;
        pageTitle: (environment: string) => string;
        page: string;
        pageHint: string;
        install: (environment: string) => string;
        installing: string;
        skip: string;
        which: string;
        notInApp: (table: string) => string;
        oldBar: string;
    };
    iconMissing: string;
    /** For a button of Microsoft that gets its own icon back, which no other table has. */
    iconUnknown: string;
    load: { loading: string; refreshing: string; problems: Record<Problem, string>; retry: string };
    checks: {
        not: (text: string) => string;
        and: string;
        or: string;
        always: string;
        never: string;
        assumed: string;
        inRecord: (values: string) => string;
        nowhere: Record<"form" | "view", string>;
        column: (name: string) => string;
        formStates: Named;
        /** Every record that is not new. */
        saved: string;
        formState: string;
        selection: (minimum: number, maximum: number | null) => string;
        selectionKind: string;
        value: (column: string, value: string) => string;
        valueKind: string;
        script: string;
        privileges: Named;
        /** `depth` is one of `depths`. */
        privilege: (name: string, depth: string | undefined) => string;
        depths: Named;
        privilegeKind: (table: string | null) => string;
        recordPrivilegeKind: string;
        tableProperty: (property: string, expected: boolean) => string;
        tableName: (name: string) => string;
        tableKind: string;
        relationships: Named;
        app: Record<AppQuestion, string>;
        appKind: string;
        feature: (name: string, on: boolean) => string;
        anyOf: string;
        other: string;
        unexplained: string;
        formula: string;
    };
}

export const en: Messages = {
    locale: "en",
    start: {
        title: "Which buttons do you want to look at?",
        solutions: "Solution",
        findSolution: "Find a solution",
        tables: "Table",
        findTable: "Find a table",
        pickSolution: "Pick a solution first.",
        noTables: "This solution has no tables.",
        place: "Place",
        placeHint: "Your buttons are there at once. The others follow a moment later.",
        pickTable: "Pick a table first.",
        wholeApp: { name: "Whole app", hint: "not a table: the bar at the very top" },
    },
    addTable: {
        open: "Add another table",
        title: "Add a table",
        search: "Search all tables",
        hint: "Only the table with its buttons goes into the solution, without columns, forms and views.",
        none: "This solution already has all tables that can have own buttons.",
        add: "Add to the solution",
        adding: "Adding …",
        failed: (table) => `Not confirmed that ${table} is in the solution.`,
        back: "Back",
    },
    pickList: { nothingFound: "Nothing found.", more: (count) => `${count} more. Search by name.` },
    header: { changeTable: "Change table" },
    settings: {
        open: "Settings",
        title: "How much should the tool show?",
        hint: "What is off only disappears from the window. Whatever is in your ribbon always stays.",
        simple: { name: "Simple", hint: "Create, move and hide buttons, set conditions, call a function. Enough for most tasks." },
        expert: { name: "Expert", hint: "Also shows everything from the lists below. You can switch on single items too." },
        active: "active",
        groups: { daily: "Useful every day", rare: "Rarely needed" },
        features: {
            languages: { name: "Texts in several languages", hint: "Label and tooltip for each language", term: "LocLabels" },
            combining: { name: "“Or” and “not” in conditions", hint: "At least one of them is met, or exactly not", term: "OrRule, InvertResult" },
            actions: { name: "Several actions per button", hint: "A click can also open addresses", term: "Actions, Url" },
            trial: { name: "Trial run", hint: "Click the real button in the app without saving anything", term: "Debug" },
            technicalNames: { name: "Show technical names", hint: "Ids and sequence numbers next to the button", term: "Id, Sequence" },
            classicButtons: {
                name: "Create classic buttons",
                hint: "“New button” also offers buttons of the ribbon. You can always edit the ones that are there",
                term: "RibbonDiffXml",
            },
            noAnswer: { name: "Behaviour on errors", hint: "What counts when a condition gets no answer", term: "Default" },
        },
        done: "Done",
        notKept: "Your settings could not be read or saved. What you choose here counts until you close the window.",
    },
    added: {
        title: (environment) => `Added to ${environment} by this tool`,
        none: "Nothing. There is no helper page and no helper solution here.",
        kinds: {
            page: { name: "Helper page", hint: "Opens the app with its current bar and runs trials. The tool asks before it adds it again." },
            transport: {
                name: "Helper solution",
                hint: "Carries your changes when you publish. Your buttons stay without it. The next publish adds it again.",
            },
        },
        remove: (name) => `Remove ${name.toLowerCase()}`,
        removeShort: "Remove",
        removing: "Removing …",
        takesTime: "This can take a minute or two. You can go on meanwhile. Publishing and trial runs work again afterwards.",
    },
    places: {
        form: { name: "Form", hint: "Bar above a record" },
        view: { name: "View", hint: "Bar above the list" },
        top: { name: "Top bar", hint: "At the top right, on every page of every app" },
        subgrid: { name: "Subgrid", hint: "Bar of a list inside a form" },
    },
    list: {
        place: "Place",
        own: "Own buttons",
        ownCount: (count) => `${count} own`,
        none: "No own buttons here",
        add: "New button",
        addMenu: "New menu",
        kindsToAdd: {
            modern: { name: "Modern", hint: "Published in seconds, also for one app only. A click calls one function." },
            classic: { name: "Classic", hint: "Part of the ribbon, for every app. A click can call several functions or open an address." },
        },
        menu: "Menu",
        isNew: "new",
        ofMicrosoft: "Microsoft",
        modern: "modern",
        elsewhere: "Place not known",
        forAllTables: "For all tables",
        changes: "More changes",
        withoutButton: (count) => `${count} not shown as a chain`,
        kinds: { HideCustomAction: "Hides", CommandDefinition: "Command", DisplayRule: "Display Rule", EnableRule: "Enable Rule" },
        others: "Other buttons",
        atTop: { title: "Microsoft’s buttons", hint: "Search, New, Filter, Settings and Help. They cannot be changed or hidden." },
        hiddenToo: (count) => `${count} not visible`,
        off: "off",
    },
    layout: {
        resize: "Drag to change the size, double-click for the usual one",
        sizeOf: {
            list: "Width of the list",
            details: "Width of the details",
            preview: "Height of the preview",
            changes: "Width of the list",
            history: "Width of the list",
        },
        hide: { list: "Hide the list", details: "Hide the details", preview: "Hide the preview" },
        show: { list: "Show the list", details: "Show the details", preview: "Show the preview" },
        keys: { list: "Ctrl+B", details: "Ctrl+Alt+B", preview: "Ctrl+J" },
    },
    chain: {
        button: "Button",
        appearsWhen: "Appears when",
        onClick: "On click",
        onlySelected: "Selected button only",
        undo: "Undo",
        removeAction: "Remove action",
        withKey: (text) => `${text} (Del)`,
        visible: "visible now",
        hidden: "not visible now",
        inMenu: (label) => `in the menu “${label}”`,
        notInBar: "missing in the app",
        isOff: "switched off",
        barLoading: "bar is loading",
        unknown: "not known",
        needsBar: "Known as soon as the bar of the app is there",
        notInBarBrief: "The app does not have this button",
        needsUnknown: "Depends on something the tool does not know",
        opensMenu: "Opens a menu",
        entries: (count) => (count === 0 ? "no entries yet" : count === 1 ? "1 entry" : `${count} entries`),
        filledByApp: "The app looks up the entries",
        otherMenu: "Menu of the app",
        otherMenuHint: "The menu itself stays as it is. You can hide entries and add your own.",
        otherEntries: "Entries of the app",
        hiddenForAll: "hidden",
        addFirst: "Add the first entry",
        addEntry: "Entry",
        addInto: (menu) => `More entries for “${menu}”`,
        newEntry: "New entry",
        emptyMenu: "Still empty: no entry",
        takeInTitle: "What goes into the menu?",
        takeInHint: "Take in buttons you have. Their conditions and functions come along.",
        takeIn: "Existing button",
        addTo: "Add to the menu",
        noConditions: "Always visible",
        onlyWithoutSelection: "Only while no row is selected",
        menuWithoutConditions: "With a selected row, only when an entry has a rule about the selection",
        allMet: "All are met",
        met: (met, all) => `${met} of ${all}`,
        noAction: "Does nothing",
        incomplete: "Not complete yet: no action",
        whatHappens: "What should happen?",
        pickAction: "Choose an action",
        addCondition: "Add a condition",
        takeOver: "Take over from other buttons:",
        foreignCommand: "Command from elsewhere",
        empty: "This place has no own buttons yet.",
    },
    conditionPicker: {
        kicker: (button) => `Condition for ${button}`,
        title: "Add a condition",
        new: "New",
        kinds: {
            formState: { title: "Form state", hint: "New, saved or inactive" },
            value: { title: "Column value", hint: "For example: Status is “Active”" },
            selection: { title: "Selection", hint: "How many rows are selected" },
            privilege: { title: "Privilege", hint: "What the user may do" },
            javascript: { title: "Your own JavaScript", hint: "A function that returns true or false" },
        },
        allMustHold:
            "The button only shows when all of its conditions are met. If one of them should be enough, select the one that is there and then “Or another condition”.",
        allMustHoldSimple: "The button only shows when all of its conditions are met. Or should one of them be enough?",
        hint: "Or take over one that other buttons in this bar have:",
        own: "From your buttons",
        microsofts: "From Microsoft",
        usedBy: (count) => `used by ${count} ${count === 1 ? "button" : "buttons"}`,
    },
    conditionEditor: {
        rows: "Selected rows",
        minimum: "At least",
        maximum: "At most",
        noMaximum: "no limit",
        mayDo: "User may",
        column: "Column",
        findColumn: "Find a column",
        otherColumn: "Another column",
        value: "equals",
        add: "Add",
        noAnswer: {
            value: {
                title: "When the column is empty or missing",
                notMet: "The column must be on the form or in the view. Otherwise the condition is never met.",
                met: "The condition is also met while the column is empty, or not on the form or in the view.",
            },
            javascript: {
                title: "When the function gives no answer",
                notMet: "The condition is only met when the function returns true, not when it returns nothing or fails.",
                met: "The condition is also met when the function returns nothing or fails.",
            },
            opposite: {
                title: "When the function gives no answer",
                notMet: "The condition is only met when the function returns false, not when it returns nothing or fails.",
                met: "The condition is also met when the function returns nothing or fails.",
            },
        },
        met: "Condition is met",
        notMet: "Condition is not met",
        opposite: "This condition",
        mustHold: "must be met",
        mustNotHold: "must not be met",
        combineHint: "Should another condition be enough too? Or should the opposite count?",
        orElse: "Or another condition",
        orElseHint: "Then it is enough that one of them is met.",
        orElseHintSome: "Then it is enough that one of them is met. The ribbon cannot combine a privilege with JavaScript or a selection.",
        removeAlternative: (text) => `Remove “${text}”`,
        followsLater: "When somebody changes the value, the bar only follows after saving.",
        goesFor: "Change applies to",
        onlyThis: "Only this button",
        all: (count) => `All ${count} buttons`,
    },
    switchOn: { languages: "Show languages", combining: "Show “or” and “not”", actions: "Show more actions" },
    actionPicker: {
        kicker: (button) => `On a click on ${button}`,
        title: "What a click does",
        kind: "What should happen?",
        kinds: { javascript: "Call a function", url: "Open an address" },
        inTurn: "Happens in this order",
        inTurnHint: "The app does not wait: each action starts, even when the one before is still running or had an error.",
        sameWindow: "All addresses open in the same window. Only the last one stays in sight.",
        earlier: (position, name) => `Move action ${position} up: ${name}`,
        remove: (position, name) => `Remove action ${position}: ${name}`,
        add: "Another action",
        address: "Address",
        addressHint: "Begins with https:// or, for a page of this environment, with /. It opens in a new window.",
        noAddress: "The app cannot open this address. It has to begin with https://, http:// or / and must not contain spaces.",
        other: (name) => `${name} belongs to the old Outlook client. You can only move or remove it.`,
        moreHint: "Should the click do something else too, or open an address?",
        modernHint: "A modern button calls one function. Only classic buttons can call several or open an address.",
        formula: "The click runs a Power Fx formula. It can only be changed in the command designer of Power Apps. A function you choose here takes its place.",
        forExperts: "You can change what this button does once you show more actions.",
    },
    functionPicker: {
        file: "File",
        findFile: "Find a file",
        otherFile: "Another file",
        functionName: "Function",
        noneFound: "No function can be made out in this file. You can type the name.",
        typeName: "Name of the function",
    },
    parameters: {
        title: "Passes",
        nothing: "Nothing",
        unread: "The tool cannot read what the function gets. It stays as it is until you add something here:",
        add: "Add a value",
        which: "Which value?",
        find: "Find a value",
        ownHint: "A fixed value of your own",
        own: { StringParameter: "Text", IntParameter: "Number", DecimalParameter: "Number", BoolParameter: "Yes or no" },
        yesNo: { true: "Yes", false: "No" },
        earlier: (position, name) => `Move value ${position} up: ${name}`,
        remove: (position, name) => `Remove value ${position}: ${name}`,
        filledIn: {
            SelectedControlSelectedItemIds: "IDs of the selected rows",
            SelectedControlSelectedItemReferences: "Selected rows with id, name and table",
            SelectedControlSelectedItemCount: "Number of selected rows",
            FirstSelectedItemId: "ID of the first selected row",
            SelectedControl: "The list",
            SelectedControlAllItemIds: "IDs of all rows shown",
            SelectedControlAllItemReferences: "All rows shown with id, name and table",
            SelectedControlAllItemCount: "Number of all rows shown",
            SelectedControlUnselectedItemIds: "IDs of the rows not selected",
            SelectedControlUnselectedItemReferences: "Rows not selected with id, name and table",
            SelectedControlUnselectedItemCount: "Number of rows not selected",
            SelectedEntityTypeName: "Table of the list",
            SelectedEntityTypeCode: "Number of the table of the list",
            PrimaryControl: "The form",
            PrimaryControlId: "Nothing, only for old scripts",
            FirstPrimaryItemId: "ID of the record",
            PrimaryItemIds: "ID of the record in a list",
            PrimaryEntityTypeName: "Table of the record",
            PrimaryEntityTypeCode: "Number of the table of the record",
            CommandProperties: "Details about the button",
            UserLcid: "Language of the user",
            OrgLcid: "Language of the environment",
            OrgName: "Technical name of the environment",
        },
    },
    iconPicker: {
        icon: "Icon",
        change: "Change",
        title: "Change icon",
        source: "Where from",
        sources: { webResources: "Web resources", microsoft: "From Microsoft" },
        find: "Find an icon",
        icons: "Icons",
        hints: { webResources: "Only web resources of the type SVG are listed.", microsoft: "The names are short, such as “Save” or “Delete”." },
        none: "No icon",
        noneHint: "The app then shows a puzzle piece.",
        original: "Original from Microsoft",
        upload: "Upload an SVG",
        uploading: "Creating …",
        uploadFailed: (file, button) => `${file} did not become the icon of “${button}”.`,
        understood: "Got it",
        uploadHint: (solution) => `Is created at once as a web resource in ${solution}.`,
    },
    conditionGroups: {
        display: { title: "Belongs here", term: "(Display Rule)", hint: "If it is not met, the button does not belong in this bar." },
        enable: {
            title: "Possible right now",
            term: "(Enable Rule)",
            hint: "If it is not met, the action is not possible at the moment. The button is missing then, too.",
        },
    },
    preview: {
        title: "Preview",
        situation: "Situation",
        bar: "Bar",
        hint: "Click a button to select it, or a menu to open it. Drag buttons to their place.",
        hintAtTop: "The app shows only the icon here, and the label as a tooltip. Your buttons stand to the right of Microsoft’s.",
        atTop: { appName: "Name of the app", buttons: { search: "Search", add: "New", filter: "Filter", settings: "Settings", help: "Help" } },
        records: { existing: "Existing record", new: "New record", inactive: "Inactive record" },
        realRecord: "Real record",
        seenBy: (name) => `Seen by: ${name ?? "me"}`,
        seenByHint: "Shows the bar with the rights of this user",
        findUser: "Find a user",
        me: "Me",
        rightsFailed: "The rights of the user did not load. The preview takes them as given.",
        recordHint: "Shows the bar for a real record of this table and its values",
        record: (name) => `Record: ${name}`,
        withoutRecord: "Without a real record",
        findRecord: "Find a record",
        rows: (count) => (count === 0 ? "Nothing selected" : count === 1 ? "1 row" : `${count} rows`),
        more: (count, selected) => (selected === null ? `${count} more` : `${count} more, also “${selected}”`),
        less: "Show less",
        notVisible: "Not visible:",
        nothingHidden: "none of your buttons",
        menu: (label) => `Menu “${label}”`,
        noOptions: "No options available",
        hiddenOthers: (count) => (count === 1 ? "and 1 other" : `and ${count} others`),
    },
    details: {
        title: "Details",
        close: "Close details",
        otherButton: "From Microsoft or another solution",
        modernButton: "Modern button",
        shownIn: "Shown in",
        inEveryApp: "Every app",
        inOneApp: (app) => `Only ${app}`,
        shownInHint: "You can only choose this until the button is first published.",
        notOnRelatedTab: "Modern buttons for subgrids do not show in the lists on the “Related” tab. Classic ones do.",
        everyApp: "A modern button. Every app shows it.",
        onlyInApp: (app) => `A modern button. Only the app “${app}” shows it.`,
        modernHint: "It belongs to an installed solution or to all tables, so it cannot be changed here.",
        formula: "Power Fx formula",
        formulaHint: "from the command designer",
        isOffHint: "Somebody has switched this button off, so no app shows it.",
        switchOn: "Switch on",
        hiddenForAll: "Hidden for everybody in this ribbon.",
        hide: "Hide for everybody",
        later: "It can only change again once it is back after publishing.",
        cannotMove: "This button can neither be edited nor moved, because the app does not tell everything about it.",
        elsewhere: (place) => `This button belongs to “${place}” and can neither change nor be hidden here.`,
        customize: "Edit",
        customizeHint:
            "Once you edit or move this button, you have your own version of it. Changes Microsoft makes to it later no longer arrive. You can always go back to the original.",
        bound: (place) => `This entry belongs to “${place}”. It can neither move nor be hidden here.`,
        waits: "Only comes back once its menu is the original again.",
        ownVersion: "Your own version of a button of Microsoft. Changes Microsoft makes to it later do not arrive here.",
        restore: "Back to the original",
        backToMenu: "Back into its menu",
        keepsChanges: "What you have changed at it stays. The original comes back once you bring its menu back to the original.",
        showAgain: "Show again",
        hideThis: (label) => `Hide “${label}” for everybody`,
        showThisAgain: (label) => `Show “${label}” again`,
        conditionOf: (button) => `Condition of ${button}`,
        assume: "Assume in the preview",
        yes: "Met",
        no: "Not met",
        assumeHint: "The tool cannot know this. It depends on the user, the record or a script.",
        may: (name) => (name === null ? "You have this right." : `${name} has this right.`),
        mayNot: (name) => (name === null ? "You do not have this right." : `${name} does not have this right.`),
        recordHint: "The app only knows a value whose column is on the form or in the view.",
        columnNowhere: {
            form: (column) => `“${column}” is on no form of this table, so the app never knows its value here.`,
            view: (column) => `“${column}” is in no view of this table, so the app never knows its value here.`,
        },
        columnMissing: {
            form: (column, names) => `“${column}” is not on these forms, so the app does not know its value there: ${names}`,
            view: (column, names) => `“${column}” is not in these views, so the app does not know its value there: ${names}`,
        },
        unexplainedHint: "What this rule asks for is not in the data the tool has at the moment.",
        removeCondition: "Remove condition",
        sharedWith: (buttons) => `Also used by ${buttons}.`,
        id: "Id",
        sequence: "Sequence",
        forExperts: "You can only change this condition with “or” and “not”.",
        technicalNamesHint: "You can show technical names in the settings.",
        command: "Command",
        library: "File",
        functionName: "Function",
        address: "Address",
        notInBarHint:
            "The button is saved in Dataverse, but the app does not have it. It may be hidden, its command may be missing, or the app has not picked up the change.",
        hiddenBecause: "Not visible because",
        ignoresSelectionHint:
            "As soon as a row is selected, the app hides every button without a rule about the selection. A rule “any number of rows” keeps it visible.",
        visibleNow: "Visible in this situation",
        allConditions: "Conditions",
        texts: { LabelText: "Label", ToolTipTitle: "Tooltip", ToolTipDescription: "More text in the tooltip" },
        language: "Language",
        noText: (language) => `The text is missing here. Whoever uses ${language} may only see a technical name in the app.`,
        onlyOwnLanguage:
            "This changes the text in your language, the others keep theirs. Only a brand-new tooltip shows in every language, and one that you empty goes away in all of them.",
        oneLanguage: "This environment has only one language installed.",
        alwaysEveryLanguage: "Shows in every language, also after a change.",
        everyLanguage: "Shows in every language right now.",
        sameTooltip: "The tooltip says the same and changes along with it.",
        languageHint: "The list and the preview show the language you use the app in. A tooltip that you empty goes away in every language.",
        moreLanguages: (languages) => `This environment also has: ${languages}.`,
        inLanguage: (field, language) => `${field} (${language})`,
        place: "Place in the bar",
        placeAfter: (position, before) => `Place ${position}, after “${before}”`,
        placeFirst: "Place 1, at the start",
        firstAtTop: "Place 1, after “Help”",
        toTheLeft: "To the left",
        toTheRight: "To the right",
        delete: "Delete button",
        menu: "Menu",
        entryOf: (menu) => `Entry in the menu “${menu}”`,
        placeInMenu: "Place in the menu",
        placeOf: (position, count) => `${position} of ${count}`,
        up: "Up",
        down: "Down",
        toBar: "Make it a button of the bar",
        deleteMenu: "Delete menu with its entries",
        deleteEntry: "Delete entry",
        done: "Done",
        replacesHint: "Stands in the place of another button. When you delete it, the other one comes back; the preview cannot show that one.",
    },
    reasons: {
        unmet: (condition) => `not met: ${condition}`,
        ignoresSelection: "no rule about the selection",
        menu: (label) => `the menu “${label}” is not visible`,
        emptyMenu: "the app has no entry in it",
        hiddenForAll: "hidden for everybody",
    },
    drafts: {
        title: "Draft",
        restored: (when) => `This goes on with your draft from ${when}. It has not been published yet.`,
        isBehind: "Somebody has published something since that does not fit. When you publish, you decide what counts.",
        goOnWithout: "Go on without the draft",
        noEnvironment: "It does not know which environment it is connected with. Open it anew to change that.",
        notKept: "The tool cannot keep your latest changes right now. If you close the window now, they are gone.",
    },
    proposal: {
        title: "Proposal of your AI",
        buildsOn: "Builds on",
        environment: "The ribbon in the environment",
        draft: (changes) => (changes === 1 ? "Your open change" : `Your ${changes} open changes`),
        outdates: "If one of them changes, the proposal is no longer valid and the AI has to read again.",
        safety: "The AI cannot publish anything.",
        failed: "This proposal cannot be shown.",
        now: "Now",
        then: "Then",
        noBar: "The app does not tell its bar right now, so there is no preview. The changes can be accepted anyway.",
        gaps: "“Then” does not show everything that comes back. How the rest looks only the app knows.",
        marks: { new: "New", changed: "Changed" },
        pick: "Choose",
        blocked: "Needs a change you have deselected.",
        idle: "Changes nothing without the change you have deselected.",
        accept: (count) => (count === 1 ? "Accept 1 change" : `Accept ${count} changes`),
        acceptHint: "They go into your draft. Nothing is published yet.",
        taking: "Accepting …",
        compare: "Compare as XML",
        discard: "Discard",
        later: "Decide later",
    },
    findings: {
        count: (count) => (count === 1 ? "1 problem" : `${count} problems`),
        checking: "Checking …",
        failed: "The tool could not check whether these buttons are in order.",
        missing: {
            command: (id) => `There is no command “${id}”.`,
            enableRule: (id) => `There is no enable rule “${id}”.`,
            displayRule: (id) => `There is no display rule “${id}”.`,
            label: (id) => `There is no text “${id}”.`,
            template: (id) => `There is no group template “${id}”.`,
            place: (id) => `There is no place or button “${id}”.`,
            webResource: (id) => `There is no web resource “${id}”.`,
            file: (id) => `The app does not run “${id}”. It only takes web resources, with “$webresource:” in front of the name.`,
            function: (id) => `No script of this ribbon has the function “${id}”.`,
        },
        duplicate: (id) => `The id “${id}” is used twice.`,
        tooEarly: (place, sequence) => `The place “${place}” is only there from sequence ${sequence} on. This action needs at least the same.`,
        neededByTables: "Buttons of a table still use it, so it must stay.",
        unknownElement: (element, parent) => `<${element}> is not allowed inside <${parent}>.`,
        arrangement: (element) => `Something is missing inside <${element}>, or in the wrong order.`,
        unknownAttribute: (element, attribute) => `<${element}> has no attribute “${attribute}”.`,
        missingAttribute: (element, attribute) => `<${element}> needs the attribute “${attribute}”.`,
        badValue: (element, attribute, value) => `“${value}” is not allowed for “${attribute}” of <${element}>.`,
        strayText: (element) => `There is text inside <${element}> where none belongs.`,
    },
    changes: {
        count: (count) => (count === 1 ? "1 change" : `${count} changes`),
        none: "There is nothing to publish. The draft is the same as the ribbon in the environment.",
        inDoubt:
            "The draft has no changes. But the last publish was not confirmed, and what it sent may be live. Publish once more to bring this state back for sure.",
        added: "New",
        addedInEveryApp: "New, in every app",
        addedInApp: (app) => `New, only in ${app}`,
        inEveryApp: "Now shows in every app",
        onlyInApp: (app) => `Now only shows in ${app}`,
        deleted: "Deleted",
        changed: "Changed",
        moved: "Another place",
        version: "Your own version instead of Microsoft's original",
        command: "Its own conditions and its own click",
        icon: "Another icon",
        originalIcon: "The original icon again",
        entryOrder: "Entries in another order",
        hidden: "Hidden for everybody",
        original: "Microsoft's original again",
        shownAgain: "Shown again",
        text: (field, before, after) => (after ? `${field}: ${before ? `“${before}” is now ` : ""}“${after}”` : `${field} “${before}” removed`),
        conditionAdded: (condition) => `New condition: ${condition}`,
        conditionRemoved: (condition) => `Condition removed: ${condition}`,
        conditionChanged: (condition) => `Condition changed: ${condition}`,
        calls: (call) => `A click calls ${call}`,
        onlyInXml: "Only to be seen in the XML",
        discard: "Discard everything",
        view: "View",
        sideBySide: "Side by side",
        inline: "Inline",
        inEnvironment: "In the environment",
        draft: "Your draft",
    },
    history: {
        open: "History",
        of: (table) => `History of ${table}`,
        none: "There are no earlier states yet. The tool keeps the first one before it publishes something for the first time.",
        failed: "The history cannot be read.",
        original: "Original before the first change",
        neverDeleted: "is never deleted",
        found: "Changed elsewhere",
        now: "What the environment holds now",
        notKept: "Not in the history",
        changed: (first, others) => (others ? `${first} and ${others} more ${others === 1 ? "change" : "changes"}` : first),
        unknown: "Changes unknown",
        same: "No changes",
        unpublished: (changes) => `${changes}, not published yet`,
        unconfirmed: "not confirmed in the app",
        onlySent: "sent, but not confirmed",
        unreadable: "cannot be read",
        lacksModern: "cannot be brought back, because it does not say which modern buttons there were",
        inEnvironment: "in the environment",
        state: (number) => `State ${number}`,
        when: (time) => new Date(time).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" }),
        export: "Export XML",
        notExported: "The file could not be saved.",
        bar: (place) => `The bar with this state: ${place}`,
        appBehind: "The app has not confirmed the current state yet, so old buttons may still show in this bar, and new ones may be missing.",
        effects: "What changes when you go back",
        returns: "Comes back",
        goes: "Goes",
        changes: "Changes",
        dropped: "Dropped",
        openChanges: (count) => (count === 1 ? "Your open change" : `Your ${count} open changes`),
        undoHint: "“Undo” brings them back until you or somebody else publishes.",
        rest: "Everything else stays as it is.",
        asXml: "Compare as XML",
        sameWay: "Going back is a publish like any other, with the same checks. If the old state has errors, you see what to fix first.",
        currentHint: "The environment holds this state right now.",
        unconfirmedHint: "The environment holds this state, but nobody has seen it in the app yet. Publishing it again renews the bar.",
        busy: "Look at the result of the last publish first.",
        repeat: "Publish again",
        openAsDraft: "Load as draft",
        goBack: "Compare and go back",
    },
    publish: {
        open: "Publish",
        running: "Publishing …",
        seeResult: "See the result",
        checked: "Checked",
        checks: { schema: "The XML follows the schema", references: "Everything it points to exists", ids: "No id is used twice" },
        problems: "This cannot be published",
        unfinished: (button, what) => `“${button}”: ${what}`,
        safety: "The current state is kept first",
        safetyHint:
            "Takes 30 to 60 seconds, for modern buttons only a few. If somebody else has changed the buttons since you loaded them, nothing is sent. Other open changes to the table, for example to forms, get published as well.",
        back: "Back to the draft",
        noEnvironment: "The tool does not know which environment it is connected with, so it cannot publish.",
        send: (environment) => `Publish to ${environment}`,
        title: (environment) => `Publishing to ${environment}`,
        seconds: (milliseconds) => `${(milliseconds / 1000).toLocaleString("en", { maximumFractionDigits: milliseconds < 10_000 ? 1 : 0 })} s`,
        since: (time) => `${time} so far. It takes 30 to 60 s in total, for modern buttons only a few.`,
        steps: {
            check: { running: "Checking", done: "Checked and read back", hint: "The import file holds exactly your draft" },
            backup: { running: "Keeping the current state", done: "Current state kept", hint: "Nobody has published anything since you loaded it" },
            commands: { running: "Sending the modern buttons", done: "Modern buttons sent", hint: "All of them or none" },
            import: { running: "Importing", done: "Imported", hint: "Only this ribbon" },
            publish: { running: "Publishing the table", done: "Table published", hint: "With all of its open changes" },
            refresh: { running: "Renewing the bar of the app", done: "Bar of the app renewed", hint: "The app would go on showing the old bar otherwise" },
            prove: { running: "Looking everything up", done: "Looked up", hint: "In the environment and in the app" },
        },
        ofWholeApp: {
            safetyHint:
                "Takes 30 to 90 seconds. If somebody else has changed the buttons since you loaded them, nothing is sent. Your buttons then show in every app. The solution takes along everything somebody has given to the whole app or to all tables.",
            publish: { running: "Publishing the top bar", done: "Top bar published", hint: "For every app" },
        },
        background: "Keep working",
        places: { environment: "Environment", solution: "Solution", app: "App" },
        verdicts: {
            proven: { title: (time) => `It has arrived, after ${time}`, hint: "Every change was found in the environment and in the app." },
            notVisible: {
                title: () => "Published, but the app does not show everything",
                hint: "Nothing is missing. For a part of your changes, the data of the app does not tell whether they have arrived.",
            },
            ownLanguage: {
                title: () => "Published, and seen in the app in your language",
                hint: "Every change is in the environment, also the texts in other languages. But the app only shows your language to the tool.",
            },
            notAllInSolution: {
                title: () => "Published, but the solution does not hold everything",
                hint: "The environment has your state. Try again: that adds the missing parts to the solution.",
            },
            missing: {
                title: () => "Published, but not confirmed in the app",
                hint: "The environment has your state. The bar of the app does not show it yet. Try again: that renews the bar once more.",
            },
            notInEnvironment: {
                title: () => "The environment has another state than your draft",
                hint: "Somebody else may have published at the same time. Try again to see what is different.",
            },
            notRead: {
                title: () => "Sent, but not confirmed",
                hint: "Not everything could be looked up. Try again to be sure.",
            },
        },
        inEnvironment: "The published state is the same as your draft.",
        notInEnvironment: "These parts are not as in your draft:",
        inSolution: (table, solution) => `${table} is part of ${solution}.`,
        partsNotInSolution: "These parts are not in the solution:",
        inApp: "The bar holds all of your changes.",
        notInApp: "The bar does not have these parts, or still has the old ones:",
        notVisible: "Its data does not tell anything about:",
        onlyOwnLanguage: "The bar shows your changes in your language. In another one, only a user who has it can see them:",
        isRepeat: "The app shows this state. Nobody knows whether it has shown another one before.",
        notRead: "Could not be looked up:",
        failed: {
            title: "Publishing did not work",
            before: "Nothing has changed in the environment. Your draft is still here.",
            after: "The publish broke off on its way. Your draft is still here. Try again to bring it to an end.",
            stored: "The environment already holds your draft, but the app may still show the old bar. Try again to bring it to an end.",
        },
        blocked: { title: "Nothing was sent: the draft has errors", hint: "This ribbon would be broken." },
        notInSolution: {
            title: "Nothing was sent: the table is not in the solution",
            hint: (table, solution) => `${table} is no longer part of ${solution}. Add it again to go on.`,
            add: "Add and publish",
        },
        otherEnvironment: {
            title: "Nothing was sent: the connection does not fit",
            hint: "The tool does not find the environment this window was opened for. It may be connected with another one by now. Connect it again and try once more, or open the tool anew.",
        },
        conflict: {
            title: "Nothing was sent: somebody else has published",
            hint: "Somebody has changed these buttons since you loaded them. This is what is different:",
            overlap: "You both have changed the same part, so your changes do not fit on top of the new state.",
            arrived: (names) => `Of your own changes, these are live already: ${names.join(", ")}.`,
            before: "When you loaded it",
            after: "In the environment now",
            keep: "Put my changes on top",
            drop: "Discard my changes",
        },
        othersHint: "Other users may still see the old bar until their app gets the new one.",
        retry: "Try again",
        goBack: "Back to the state before",
        goOn: "Keep working",
    },
    trial: {
        open: "Try it out",
        title: "Trial run",
        start: "Try it in the real app",
        starting: "Opening …",
        hint: "The app opens in your browser. You click the button there and see what it does. Nothing is saved.",
        withoutDraft: "You try what is published, without the changes in your draft.",
        ownRights: (user) => `You try it with your own rights, not with those of ${user}.`,
        publishFirst: "The app does not have this button yet. Publish it first, then you can try it here.",
        notInItsApp: (app) => `Only the app “${app}” shows this button, and the table is not part of it.`,
        onlyDev: "You can only do this in a development environment, because it needs a helper page there.",
        page: "The app runs inside this page. It blocks everything that would save something, and shows you step by step what the button does.",
    },
    openApp: {
        open: "See it in the app",
        opening: "Opening …",
        where: (table) => `The app opens with the list of ${table}. To see the bar of the form, open a record there.`,
        whereAtTop: "You find your buttons at the top right, on every page of the app.",
        failed: "That did not work.",
        noApp: "There is no app in this environment.",
        pageTitle: (environment) => `Add a helper page to ${environment}?`,
        page: "Without it your browser may show the old bar for a while, even after a reload. The page clears what your browser remembers of the app and then opens it.",
        pageHint:
            "This takes about 10 seconds and is needed only once. The page comes with a solution of its own (cmdkit_open), which you can delete at any time.",
        install: (environment) => `Add it to ${environment} and open the app`,
        installing: "Adding it …",
        skip: "Just open the app",
        which: "Which app?",
        notInApp: (table) => `No app holds ${table}. You can still look at its bar in any of them.`,
        oldBar: "Your browser may show the old bar for a while, even after a reload.",
    },
    iconMissing: "The icon could not be loaded",
    iconUnknown: "The original icon. It shows again once this is published.",
    load: {
        loading: "Loading …",
        refreshing: "Updating …",
        problems: {
            timeLimit: "No answer within 30 seconds.",
            unreadable: "A part of this ribbon cannot be read. The tool shows none of it, so that nothing goes missing unnoticed.",
            draftUnread: "Your draft cannot be read right now. If you go on without it, your next change replaces it.",
            outdatedPlan: "The ribbon or your draft has changed since this was proposed. Ask your AI to read again and to make a new proposal.",
            failingPlan: "A part of the proposal does not work right now. Try again, or ask your AI for a new one.",
            incomplete: "The answer of Dataverse is incomplete.",
            otherEnvironment: "The tool is no longer connected with the environment this window was opened for. Connect it again, or open the tool anew.",
            noSvg: "This is no SVG the app can draw.",
            nameTaken: "Another web resource already has this name. Rename your file. Taken is:",
            notInSolution: "The web resource exists now, but is not in the solution yet. Upload the same file again.",
            busy: "Dataverse is installing or removing another solution and takes no second one meanwhile. Try again in a minute.",
            noTransactions:
                "This version of the ToolBox cannot send all changes as one, which modern buttons need. Nothing was sent. Publish in the desktop app of the Power Platform ToolBox.",
            noBar: "The app has no bar for this place.",
        },
        retry: "Try again",
    },
    checks: {
        not: (text) => `Not: ${text}`,
        and: " and ",
        or: " or ",
        always: "Always met",
        never: "Never met",
        assumed: "assumed",
        inRecord: (values) => `In the record: ${values}`,
        nowhere: { form: "on no form", view: "in no view" },
        column: (name) => name,
        formStates: { Create: "Record is new", Existing: "Record is saved and editable", ReadOnly: "Record is read-only", Disabled: "Record is inactive" },
        saved: "Record is saved",
        formState: "Form state",
        selection: (minimum, maximum) => {
            if (maximum === 0) return "No row selected";
            if (minimum === maximum) return minimum === 1 ? "Exactly 1 row selected" : `Exactly ${minimum} rows selected`;
            if (maximum === null) return minimum === 0 ? "Any number of rows selected" : `At least ${minimum} ${minimum === 1 ? "row" : "rows"} selected`;
            return `${minimum} to ${maximum} rows selected`;
        },
        selectionKind: "Selection",
        value: (column, value) => (value ? `${column} is “${value}”` : `${column} is empty`),
        valueKind: "Column value",
        script: "JavaScript",
        privileges: {
            Create: "create",
            Read: "read",
            Write: "edit",
            Delete: "delete",
            Assign: "assign",
            Share: "share",
            Append: "append",
            AppendTo: "append to",
        },
        privilege: (name, depth) => (depth === undefined ? `User may ${name}` : `User may ${name} (${depth})`),
        depths: { Local: "in the business unit", Deep: "in the business unit and those below", Global: "in the whole organization" },
        privilegeKind: (table) => (table ? `Privilege on ${table}` : "Privilege"),
        recordPrivilegeKind: "Privilege on this record",
        tableProperty: (property, expected) => `${property} is ${expected ? "on" : "off"}`,
        tableName: (name) => `Table is ${name}`,
        tableKind: "Table",
        relationships: { NoRelationship: "List without a relationship", OneToMany: "List of a 1:N relationship", ManyToMany: "List of an N:N relationship" },
        app: {
            modernApp: "Runs in the modern app",
            oldClient: "Runs in the old web client",
            browser: "Runs in the browser",
            outlook: "Runs in Outlook",
            online: "Is online",
            offline: "Is offline",
            phone: "Runs on a phone",
            notTablet: "Does not run on a tablet",
            quickAction: "Is a quick action in a row",
            oldPage: "Is a page of the old web client",
        },
        appKind: "App",
        feature: (name, on) => `Switch ${name} is ${on ? "on" : "off"}`,
        anyOf: "One is enough",
        other: "Rule",
        unexplained: "Not known here",
        formula: "Its Power Fx formula says yes",
    },
};
