const PATHS = {
    button: "M2.5 5h11v6h-11zM5.5 8h5",
    form: "M2.5 2.5h11v11h-11zM5 5.5h6M5 8h6M5 10.5h3",
    view: "M2.5 3h11v10h-11zM2.5 6.3h11M2.5 9.6h11",
    subgrid: "M2.5 2.5h11v11h-11zM5 8h6v3.5H5zM5 5h4",
    top: "M2.500 3h11v10h-11zM2.500 6h11M10 4.500h1.500",
    bolt: "M9 1.5L3.5 9H8l-1 5.5L12.5 7H8z",
    check: "M3 8.5l3.2 3L13 4.5",
    close: "M4 4l8 8M12 4l-8 8",
    down: "M4 6l4 4 4-4",
    up: "M4 10l4-4 4 4",
    menu: "M3 4h10M3 8h10M3 12h10",
    toBar: "M3 13V8a3 3 0 0 1 3-3h7M10 2l3 3-3 3",
    plus: "M8 3v10M3 8h10",
    open: "M7 3.500H3v9.500h9.500V9M9.500 2.500h4v4M13.500 2.500L7.500 8.500",
    play: "M5 3l8 5-8 5z",
    left: "M10 4L6 8l4 4",
    right: "M6 4l4 4-4 4",
    undo: "M5.500 3L2.500 6l3 3M2.500 6h7a4 4 0 0 1 0 8H6",
    trash: "M3 4.500h10M6 4.500v-2h4v2M4.500 4.500l.500 9h6l.500-9",
    bot: "M3 6h10v7.500H3zM8 6V3M8 2.500v.1M6 9v1M10 9v1M1.500 8.500v2.500M14.500 8.500v2.500",
    solution: "M8 2l5.5 3v6L8 14l-5.500-3V5zM2.500 5L8 8l5.500-3M8 8v6",
    visible:
        "M1.500 8s2.500-4.500 6.500-4.500S14.500 8 14.500 8s-2.500 4.500-6.500 4.500S1.500 8 1.500 8M8 6.200a1.800 1.800 0 1 1 0 3.600a1.800 1.800 0 0 1 0-3.600",
    hidden: "M2.5 2.5l11 11M4 5C2.4 6.3 1.5 8 1.5 8S4 12.5 8 12.5c1.2 0 2.200-.4 3.100-.9M7 3.600c.3 0 .7-.1 1-.1c4 0 6.500 4.500 6.500 4.500s-.6 1.100-1.700 2.200",
    warning: "M8 2.5L14 13H2zM8 6.500v3M8 11.300v.1",
    save: "M3 3h8l2 2v8H3zM5.500 3v3h4.500V3M5.500 13V9.500h5V13",
    refresh: "M13 8a5 5 0 1 1-1.500-3.600M13 2.500V5h-2.500",
    gear: "M6.8 3.6L6.9 1.7L9.1 1.7L9.2 3.6L10.3 4L11.7 2.8L13.2 4.3L12 5.7L12.4 6.8L14.3 6.9L14.3 9.1L12.4 9.2L12 10.3L13.2 11.7L11.7 13.2L10.3 12L9.2 12.4L9.1 14.3L6.9 14.3L6.8 12.4L5.7 12L4.3 13.2L2.8 11.7L4 10.3L3.6 9.2L1.7 9.1L1.7 6.9L3.6 6.8L4 5.7L2.8 4.3L4.3 2.8L5.7 4zM8 6a2 2 0 1 1 0 4a2 2 0 0 1 0-4",
    focus: "M8 2a6 6 0 1 1 0 12a6 6 0 0 1 0-12M8 5.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 0 1 0-5",
};
export type IconName = keyof typeof PATHS;

export const Icon = ({ name, size = 15 }: { name: IconName; size?: number }) => (
    <svg className="icon" width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
        <path d={PATHS[name]} />
    </svg>
);
