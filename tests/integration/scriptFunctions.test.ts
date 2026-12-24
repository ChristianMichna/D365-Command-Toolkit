import { describe, expect, it } from "vitest";
import { functionsIn } from "../../src/core/scriptFunctions";

/** The ways people write scripts for model-driven apps, and what a button can call in each. */
const STYLES: Array<[style: string, script: string, functions: string[]]> = [
    [
        "plain functions",
        "function approve() { function inner() {} } async function later() {} var quick = () => {}; var title = 'x';",
        ["approve", "later", "quick"],
    ],
    [
        "a namespace",
        `var Contoso = window.Contoso || {};
         Contoso.Order = Contoso.Order || {};
         Contoso.Order.approve = function (form) { this.busy = function () {}; };
         window.Contoso.Order.reject = Contoso.Order["close"] = async (form) => {};
         Contoso.Order.title = "x";`,
        ["Contoso.Order.approve", "Contoso.Order.close", "Contoso.Order.reject"],
    ],
    [
        "a namespace somebody checks first",
        'if (typeof Contoso === "undefined") { var Contoso = { __namespace: true }; } Contoso.Order = { approve() {}, sub: { close: function () {} }, title: "x" };',
        ["Contoso.Order.approve", "Contoso.Order.sub.close"],
    ],
    [
        "a module that returns what others may call",
        "var Contoso = (function () { var ok = function () {}; function no() {} function hidden() {} return { approve: ok, reject: no }; })();",
        ["Contoso.approve", "Contoso.reject"],
    ],
    [
        "a module that gets its namespace",
        "(function (ns) { 'use strict'; const helper = () => {}; ns.approve = function () {}; })(window.Contoso = window.Contoso || {});",
        ["Contoso.approve"],
    ],
    [
        "a TypeScript namespace",
        `"use strict"; var Contoso;
         (function (Contoso) { var Order; (function (Order) {
             function approve() {} Order.approve = approve; function hidden() {}
         })(Order = Contoso.Order || (Contoso.Order = {})); })(Contoso || (Contoso = {}));`,
        ["Contoso.Order.approve"],
    ],
    ["a class", "class Order { static approve() {} close() {} static #hidden() {} } window.Contoso = { Order };", ["Contoso.Order.approve"]],
    [
        "a bundle of Rollup",
        "var Contoso = (function (exports) { 'use strict'; const ok = () => {}; exports.approve = ok; Object.defineProperty(exports, '__esModule', { value: true }); return exports; })({});",
        ["Contoso.approve"],
    ],
    [
        "a bundle of esbuild",
        `"use strict"; var Contoso = (() => {
            var __defProp = Object.defineProperty;
            var __export = (target, all) => { for (var name in all) __defProp(target, name, { get: all[name], enumerable: true }); };
            var __toCommonJS = (mod) => mod;
            var index_exports = {};
            __export(index_exports, { approve: () => approve, Order: () => Order, VERSION: () => VERSION });
            function approve() {} var Order = { close() {} }; var VERSION = "1";
            return __toCommonJS(index_exports); })();`,
        ["Contoso.Order.close", "Contoso.approve"],
    ],
    [
        "a bundle of webpack for old browsers",
        `var Contoso; (function () { var r = { d: function (e, all) {} }, x = {};
            r.d(x, { VERSION: function () { return v; }, Order: function () { return o; }, approve: function () { return a; } });
            var v = "1", o = { close: function () {} }; function a() {} Contoso = x; })();`,
        ["Contoso.Order.close", "Contoso.approve"],
    ],
    [
        "a module that checks its namespace again",
        "(function (ns) { var ns = ns || {}; ns.approve = function () {}; })(window.Contoso = {});",
        ["Contoso.approve"],
    ],
    [
        "values that are worked out when somebody asks",
        "var Contoso = { get version() { return 1; } }; class Order { static get status() { return 1; } } window.Order = Order;",
        [],
    ],
    ["functions that are added to a namespace", "Object.assign(window.Contoso = {}, { form: () => form });", ["Contoso.form"]],
    [
        "a minified module",
        "!function(o){o.approve=function(){},o.reject=function(){}}(window.Contoso||(window.Contoso={}));",
        ["Contoso.approve", "Contoso.reject"],
    ],
    ["an object that holds itself", "var Contoso = { approve: function () {} }; Contoso.default = Contoso;", ["Contoso.approve"]],
    ["names the app does not see", "const Contoso = { approve() {} }; let quick = () => {}; class Order { static approve() {} }", []],
    [
        "names the app does not see, inside a block",
        "{ const quick = () => {}; let Contoso = { approve() {} }; function plain() {} } if (true) { class Order { static approve() {} } var later = () => {}; }",
        ["later", "plain"],
    ],
    ["names in quotes", "var Contoso = { 'approve': function () {} };", ["Contoso.approve"]],
    ["a script that catches its errors", "try { var Contoso = {}; Contoso.approve = function () {}; } catch (error) {}", ["Contoso.approve"]],
    [
        "what a call with a function returns, which is not that function",
        "var ready = $(function () {}); var Contoso = { names: [1].map(function (x) { return x; }), approve: debounce(save) }; function save() {}",
        ["Contoso.approve", "save"],
    ],
    ["two objects that hold each other", "var A = { run: function () {} }, B = {}; A.b = B; B.a = A;", ["A.run"]],
    ["a name no ribbon can hold", "var Contoso = { prüfen: function () {}, 'a-b': function () {} };", []],
    ["a file that is no script", "var = ;", []],
];

describe("the functions a button can call", () => {
    it.each(STYLES)("are found in %s", (_style, script, functions) => {
        expect(functionsIn(script)).toEqual(functions);
    });
});
