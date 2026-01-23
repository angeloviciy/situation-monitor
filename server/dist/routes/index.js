"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.debugRouter = exports.sourcesRouter = exports.feedsRouter = void 0;
var feeds_1 = require("./feeds");
Object.defineProperty(exports, "feedsRouter", { enumerable: true, get: function () { return __importDefault(feeds_1).default; } });
var sources_1 = require("./sources");
Object.defineProperty(exports, "sourcesRouter", { enumerable: true, get: function () { return __importDefault(sources_1).default; } });
var debug_1 = require("./debug");
Object.defineProperty(exports, "debugRouter", { enumerable: true, get: function () { return __importDefault(debug_1).default; } });
//# sourceMappingURL=index.js.map