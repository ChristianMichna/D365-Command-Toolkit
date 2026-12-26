/** Everything about the selected button or condition. */
import type { ReactNode } from "react";
import type { Finding } from "../../core/ribbon/check";
import { conditionKey, scriptsIn } from "../../core/ribbon/conditions";
import type { BarLocation } from "../../core/ribbon/location";
import type { ButtonIcon as IconReference } from "../../core/ribbon/icon";
import type { Action } from "../../core/ribbon/ownChains";
import type { PreviewButton, Visibility } from "../../core/ribbon/preview";
import { screensWithout, type Screen } from "../../core/screens";
import { conditionText, parametersText, problemText, reasonText, recordText, screenAt } from "../ribbonText";
import { useFeature } from "../features";
import { focusAround } from "../focusAround";
import { useMessages } from "../i18n";
import { columnsIn, onlyAppOf, type ChainState, type ConditionState } from "../workspace";
import { ButtonIcon } from "./ButtonIcon";
import { FeatureHint } from "./FeatureHint";
import { Icon } from "./Icon";

const Field = ({ name, children }: { name: string; children: ReactNode }) => (
    <div className="detail">
        <dt>{name}</dt>
        <dd className="technical">{children}</dd>
    </div>
);

/** Ids and numbers of the ribbon, for those who want to see them. */
function TechnicalNames({ of }: { of: Array<[name: string, value: string | number | null]> }) {
    const m = useMessages();
    if (!useFeature("technicalNames")) return <p className="hint">{m.details.technicalNamesHint}</p>;
    return (
        <dl>
            {of.map(
                ([name, value]) =>
                    value !== null && (
                        <Field key={name} name={name}>
                            {value}
                        </Field>
                    ),
            )}
        </dl>
    );
}

/** What stands in the panel. The panel itself stays when this changes, and keeps the focus. */
export const Panel = ({ kicker, title, icon, children }: { kicker: string; title: string; icon?: IconReference; children: ReactNode }) => (
    <>
        <div>
            <span className="kicker">{kicker}</span>
            <h2>
                {icon && <ButtonIcon icon={icon} />}
                {title}
            </h2>
        </div>
        {children}
    </>
);

export function DoneButton({ onDone }: { onDone: () => void }) {
    return (
        <button
            type="button"
            className="button"
            onClick={(event) => {
                focusAround(event);
                onDone();
            }}
        >
            {useMessages().details.done}
        </button>
    );
}

/** Says where the app does not know the value a condition asks for. */
function ColumnWarnings({ columns, location, screens }: { columns: string[]; location: BarLocation; screens: Screen[] }) {
    const { details: m, checks } = useMessages();
    const place = screenAt(location);
    return columns.map((column) => {
        const without = screensWithout(column, screens);
        if (!without.length) return null;
        const name = checks.column(column);
        return (
            <p key={column} className="notice">
                {without.length === screens.length
                    ? m.columnNowhere[place](name)
                    : m.columnMissing[place](name, without.map((screen) => screen.name).join(", "))}
            </p>
        );
    });
}

interface ConditionProps {
    button: string;
    location: BarLocation;
    /** The forms or views the user may have open, as soon as they are known. */
    screens: Screen[] | undefined;
    /** Whose rights the preview goes by. Null for the user of the tool. */
    user: string | null;
    state: ConditionState;
    findings: Finding[];
    /** The labels of the other own buttons with this condition. */
    sharedWith: string[];
    /** What the user can change. It says itself which function it is about. */
    children: ReactNode;
    /** Whether the user could change it with a feature that is off. */
    isForExperts: boolean;
    onAnswer: (met: boolean) => void;
    /** Null while it cannot be taken away. */
    onRemove: (() => void) | null;
}

export function ConditionDetails({
    button,
    location,
    screens,
    user,
    state: { condition, answer, assumed, values },
    findings,
    sharedWith,
    onAnswer,
    onRemove,
    children,
    isForExperts,
}: ConditionProps) {
    const m = useMessages();
    const group = m.conditionGroups[condition.type];
    const inRecord = recordText(values, m);
    const [right, ...others] = condition.checks;
    const isAboutRight = right?.kind === "privilege" && !others.length && !assumed;
    return (
        <Panel kicker={m.details.conditionOf(button)} title={conditionText(condition, m).text}>
            <div className="explanation">
                <strong>
                    {group.title} {group.term}
                </strong>
                <span>{group.hint}</span>
            </div>
            <Findings of={findings} />
            {inRecord && (
                <div className="explanation">
                    <strong>{inRecord}</strong>
                    {!screens?.length && <span>{m.details.recordHint}</span>}
                </div>
            )}
            {isAboutRight && (
                <div className="explanation">
                    <strong>{(answer === "yes") === right.inverted ? m.details.mayNot(user) : m.details.may(user)}</strong>
                </div>
            )}
            <ColumnWarnings columns={columnsIn(condition.checks)} location={location} screens={screens ?? []} />
            {sharedWith.length > 0 && <p className="hint">{m.details.sharedWith(sharedWith.join(", "))}</p>}
            {children}
            {isForExperts && <FeatureHint feature="combining" text={m.details.forExperts} />}
            {assumed && (
                <div className="assume">
                    <span className="label">{m.details.assume}</span>
                    <div className="segments" role="group" aria-label={m.details.assume}>
                        <button type="button" aria-pressed={answer !== "no"} onClick={() => onAnswer(true)}>
                            {m.details.yes}
                        </button>
                        <button type="button" aria-pressed={answer === "no"} onClick={() => onAnswer(false)}>
                            {m.details.no}
                        </button>
                    </div>
                    <p className="hint">{condition.checks.some((check) => check.kind === "unexplained") ? m.details.unexplainedHint : m.details.assumeHint}</p>
                </div>
            )}
            {!children &&
                scriptsIn(condition.checks).map((script, index) => (
                    <dl key={index}>
                        <Field name={m.details.functionName}>{script.functionName}</Field>
                        <Field name={m.details.library}>{script.library}</Field>
                    </dl>
                ))}
            <TechnicalNames of={[[m.details.id, condition.id]]} />
            {onRemove && (
                <button
                    type="button"
                    className="button"
                    onClick={(event) => {
                        focusAround(event);
                        onRemove();
                    }}
                >
                    <Icon name="trash" />
                    {m.details.removeCondition}
                </button>
            )}
        </Panel>
    );
}

function HideButton({ isHidden, onToggle }: { isHidden: boolean; onToggle: () => void }) {
    const { details: m } = useMessages();
    return (
        <button type="button" className="button" onClick={onToggle}>
            <Icon name={isHidden ? "visible" : "hidden"} />
            {isHidden ? m.showAgain : m.hide}
        </button>
    );
}

function HiddenNotice({ visibility }: { visibility: Visibility }) {
    const m = useMessages();
    if (visibility.visible) return null;
    const { reason } = visibility;
    return (
        <p className="notice">
            {m.details.hiddenBecause}: {reasonText(reason, m)}
            {reason.kind === "ignoresSelection" && <span className="more">{m.details.ignoresSelectionHint}</span>}
        </p>
    );
}

/** What is wrong with a button. */
export function Findings({ of }: { of: Finding[] }) {
    const m = useMessages();
    return of.map((finding, index) => (
        <p key={index} className="notice">
            {problemText(finding.problem, m)}
        </p>
    ));
}

/** @param app The only one that shows the button. */
function ModernHint({ app }: { app: string | null }) {
    const { details: m } = useMessages();
    return <p className="hint">{app === null ? m.everyApp : m.onlyInApp(app)}</p>;
}

/** What a click does, to look at. */
function Actions({ of, location }: { of: Action[]; location: BarLocation | null }) {
    const m = useMessages();
    return of.map((action, index) => (
        <dl key={index}>
            {action.kind === "javascript" && <Field name={m.details.functionName}>{action.functionName}</Field>}
            {action.kind === "javascript" && <Field name={m.details.library}>{action.library}</Field>}
            {action.kind === "javascript" && (
                <Field name={m.parameters.title}>{parametersText(action.parameters, location, m.parameters) || m.parameters.nothing}</Field>
            )}
            {action.kind === "url" && <Field name={m.details.address}>{action.address}</Field>}
        </dl>
    ));
}

export function OwnButtonDetails({
    state: { chain, status, visibility },
    findings,
    onSwitchOn,
    canChooseApp,
    children,
}: {
    state: ChainState;
    findings: Finding[];
    /** Null while it is not switched off. */
    onSwitchOn: (() => void) | null;
    /** Whether the user can still say which apps show it. */
    canChooseApp: boolean;
    /** What the user can change. */
    children: ReactNode;
}) {
    const m = useMessages();
    const around = chain.menus.at(-1);
    const { modern } = chain.button;
    const kicker = around ? m.details.entryOf(around.label) : chain.button.menu ? m.details.menu : m.chain.button;
    return (
        <Panel kicker={kicker} title={chain.button.label} icon={chain.button.icon}>
            <Findings of={findings} />
            {modern && !canChooseApp && <ModernHint app={onlyAppOf(chain)} />}
            {onSwitchOn ? (
                <>
                    <p className="notice">{m.details.isOffHint}</p>
                    <button type="button" className="button" onClick={onSwitchOn}>
                        <Icon name="visible" />
                        {m.details.switchOn}
                    </button>
                </>
            ) : (
                status === "missing" && <p className="notice">{m.details.notInBarHint}</p>
            )}
            {status === "hidden" && <HiddenNotice visibility={visibility} />}
            {children}
            <Actions of={chain.actions} location={chain.button.location} />
            <TechnicalNames
                of={[
                    [m.details.id, chain.button.id],
                    [m.details.command, chain.button.command],
                    [m.details.sequence, chain.button.sequence],
                ]}
            />
        </Panel>
    );
}

export function OtherButtonDetails({
    kicker,
    location,
    button: { control, visibility },
    conditions,
    isHidden,
    isWaiting,
    home,
    onToggle,
    onCustomize,
    onAddEntry,
    actions,
    children,
}: {
    kicker: string;
    location: BarLocation;
    button: PreviewButton;
    conditions: ConditionState[];
    /** Whether the own ribbon hides it for everybody. */
    isHidden: boolean;
    /** It can only come back with something else. */
    isWaiting: boolean;
    /** The name of the bar it belongs to, if that is another one. Then it can only be looked at. */
    home: string | null;
    /** Hides it, or shows it again. Null until the own ribbon is there. */
    onToggle: (() => void) | null;
    /** Makes it an own version the user can edit. Null while nobody can. */
    onCustomize: (() => void) | null;
    /** Null for a button without a menu, and while nothing can be added. */
    onAddEntry: (() => void) | null;
    /** What a click does, as far as it is known. */
    actions: Action[];
    /** The icon and the place, as far as they can change. */
    children: ReactNode;
}) {
    const m = useMessages();
    const { modern } = control;
    return (
        <Panel kicker={modern ? m.details.modernButton : kicker} title={control.label} icon={control.icon}>
            {modern && <ModernHint app={modern.app} />}
            {isHidden ? (
                <p className="notice">{m.details.hiddenForAll}</p>
            ) : visibility.visible ? (
                <p className="hint">{m.details.visibleNow}</p>
            ) : (
                <HiddenNotice visibility={visibility} />
            )}
            {onCustomize && (
                <button type="button" className="button primary" onClick={onCustomize}>
                    <Icon name="edit" />
                    {m.details.customize}
                </button>
            )}
            {onToggle && !modern && !isWaiting && !home && <HideButton isHidden={isHidden} onToggle={onToggle} />}
            {onCustomize && <p className="hint">{m.details.customizeHint}</p>}
            {modern ? <p className="hint">{m.details.modernHint}</p> : children}
            {home && <p className="hint">{m.details.elsewhere(home)}</p>}
            {isWaiting && <p className="hint">{m.details.waits}</p>}
            {onAddEntry && (
                <button type="button" className="button dashed" onClick={onAddEntry}>
                    <Icon name="plus" />
                    {m.chain.newEntry}
                </button>
            )}
            {conditions.length > 0 && <span className="label">{m.details.allConditions}</span>}
            <ul className="plain conditions-list">
                {conditions.map(({ condition, answer, assumed, nowhere }) => (
                    <li key={conditionKey(condition)} className={`condition ${answer}`} title={condition.id}>
                        <Icon name={answer === "no" ? "close" : "check"} />
                        <span className="row-text wrap">
                            <span>{conditionText(condition, m).text}</span>
                            {nowhere.length > 0 && <span className="secondary">{m.checks.nowhere[screenAt(location)]}</span>}
                            {assumed && <span className="secondary">{m.checks.assumed}</span>}
                        </span>
                    </li>
                ))}
            </ul>
            <Actions of={actions} location={location} />
            <TechnicalNames
                of={[
                    [m.details.id, control.id],
                    [m.details.command, control.command],
                    [m.details.sequence, control.sequence],
                ]}
            />
        </Panel>
    );
}
