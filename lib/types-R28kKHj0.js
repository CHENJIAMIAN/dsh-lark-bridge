import z from "@deepseek-ai/schemastery";
import os, { homedir } from "node:os";
import fs, { appendFileSync, mkdirSync, promises, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createLarkChannel, registerApp } from "@larksuite/channel";
import { createHash, randomUUID } from "node:crypto";
import path, { join, resolve } from "node:path";
import fsp, { open, readFile, readdir, stat } from "node:fs/promises";
import { exec, execFile } from "node:child_process";
import http from "node:http";
import { promisify } from "node:util";
import { zstdDecompress } from "node:zlib";
import qrcode from "qrcode-terminal";
//#region \0rolldown/runtime.js
var __defProp = Object.defineProperty;
var __exportAll = (all, no_symbols) => {
	let target = {};
	for (var name in all) __defProp(target, name, {
		get: all[name],
		enumerable: true
	});
	if (!no_symbols) __defProp(target, Symbol.toStringTag, { value: "Module" });
	return target;
};
//#endregion
//#region lib/types/config.js
/**
* Serializable configuration, schema, and direct-call defaults.
* @module dsh-lark-bridge/config
*/
/**
* Human-interaction tools whose answer cannot reach a chat: both ask through
* `ctx.userQuestions`, whose single provider belongs to whichever UI registered
* it first. Denied per chat agent so the model asks in the chat instead.
*/
const DEFAULT_DENY_TOOLS = [];
/**
* Default elision budgets, sized for a session someone is working in.
*
* The earlier fixed values (3 lines / 240 chars for a result, 120 chars per
* argument, 700 for a job tail) were tuned for a chat read in passing, and lost
* exactly the lines that answer "why did it fail": the last lines of a build
* log, the middle of a command. The caps still exist — a 10k-line log must not
* turn one card into a wall — they are just far enough out to keep the useful
* part. `userMessageChars` stays under the 4096-character event bound.
*/
const DEFAULT_LIMITS = {
	toolResultLines: 10,
	toolResultChars: 1600,
	toolArgChars: 400,
	toolChangeChars: 3e3,
	userMessageChars: 3e3,
	quoteChars: 6e3,
	jobTailChars: 2500,
	approvalArgChars: 1e3,
	skillPreviewChars: 2e3,
	searchSnippetChars: 200,
	sessionPromptChars: 120,
	schedulePromptChars: 120
};
/**
* Apply defaults to a configured set of elision budgets.
* @param config - the configured budgets, when any.
* @returns every budget, with defaults filled in.
*/
function resolveLimits(config) {
	return {
		toolResultLines: config?.toolResultLines ?? DEFAULT_LIMITS.toolResultLines,
		toolResultChars: config?.toolResultChars ?? DEFAULT_LIMITS.toolResultChars,
		toolArgChars: config?.toolArgChars ?? DEFAULT_LIMITS.toolArgChars,
		toolChangeChars: config?.toolChangeChars ?? DEFAULT_LIMITS.toolChangeChars,
		userMessageChars: config?.userMessageChars ?? DEFAULT_LIMITS.userMessageChars,
		quoteChars: config?.quoteChars ?? DEFAULT_LIMITS.quoteChars,
		jobTailChars: config?.jobTailChars ?? DEFAULT_LIMITS.jobTailChars,
		approvalArgChars: config?.approvalArgChars ?? DEFAULT_LIMITS.approvalArgChars,
		skillPreviewChars: config?.skillPreviewChars ?? DEFAULT_LIMITS.skillPreviewChars,
		searchSnippetChars: config?.searchSnippetChars ?? DEFAULT_LIMITS.searchSnippetChars,
		sessionPromptChars: config?.sessionPromptChars ?? DEFAULT_LIMITS.sessionPromptChars,
		schedulePromptChars: config?.schedulePromptChars ?? DEFAULT_LIMITS.schedulePromptChars
	};
}
/** Loader-visible configuration schema and defaults. */
const Config = z.object({
	appId: z.string(),
	appSecret: z.string().role("secret"),
	domain: z.string(),
	cwd: z.string(),
	provider: z.string(),
	model: z.string(),
	preset: z.string(),
	sessionScope: z.union([
		"chat",
		"chat-thread",
		"chat-sender"
	]).default("chat"),
	locale: z.union([
		"auto",
		"zh",
		"en"
	]).default("auto"),
	output: z.union(["cot", "stream"]).default("cot"),
	busyPolicy: z.union([
		"queue",
		"steer",
		"inject"
	]).default("queue"),
	showProcess: z.boolean().default(true),
	attachImages: z.boolean().default(false),
	hideProcessWhenDone: z.boolean().default(false),
	showMessageTime: z.boolean().default(true),
	syncSlashCommands: z.boolean().default(true),
	gapNoticeMinMs: z.number().min(0).default(3e4),
	chronicleEndpoint: z.string().default(""),
	briefingFile: z.string().default(""),
	autoSaveFiles: z.boolean().default(true),
	presentBridge: z.boolean().default(true),
	announceSubagents: z.boolean().default(true),
	externalMirrorChatId: z.string().default(""),
	modelCatalog: z.array(z.string()).default([]),
	chronicleSource: z.string().default("lark-bridge"),
	onboarding: z.boolean().default(true),
	denyTools: z.array(String).default([...DEFAULT_DENY_TOOLS]),
	requireMention: z.boolean().default(true),
	reactionFeedback: z.boolean().default(true),
	senderAllowlist: z.array(String),
	groupAllowlist: z.array(String),
	approvers: z.array(String),
	autoResumeGoals: z.boolean().default(false),
	resumeGoalsOnBoot: z.boolean().default(true),
	resumeGoalsBootDelaySeconds: z.number().step(1).min(0).max(600).default(8),
	notifyOverdueSchedules: z.boolean().default(true),
	overdueScheduleWindowHours: z.number().step(1).min(1).max(168).default(24),
	overdueToleranceMinutes: z.number().step(1).min(0).max(1440).default(5),
	autoDispatchOverdueSchedules: z.boolean().default(false),
	restartCommand: z.string().default(""),
	approvalReminderMs: z.number().min(0).default(0),
	notifyOnScheduleDispatch: z.boolean().default(true),
	controlPort: z.number().min(0).default(0),
	outbound: z.object({ allowedFileDirs: z.array(String) }),
	tokenPressure: z.object({
		enabled: z.boolean(),
		intervalMs: z.number().min(6e4),
		threshold: z.number().min(1)
	}),
	limits: z.object({
		toolResultLines: z.number().min(1),
		toolResultChars: z.number().min(1),
		toolArgChars: z.number().min(1),
		toolChangeChars: z.number().min(1),
		userMessageChars: z.number().min(1),
		quoteChars: z.number().min(1),
		jobTailChars: z.number().min(1),
		approvalArgChars: z.number().min(1),
		skillPreviewChars: z.number().min(1),
		searchSnippetChars: z.number().min(1),
		sessionPromptChars: z.number().min(1),
		schedulePromptChars: z.number().min(1)
	})
});
/**
* Resolve the panel/help language. Explicit `zh`/`en` wins; `auto` (and
* absent) follows the platform domain — the international Lark console lives
* at `open.larksuite.com`, the domestic Feishu one at `open.feishu.cn`.
* @param config - serialized configuration.
* @returns the resolved language.
*/
function resolveLocale(config) {
	if (config.locale === "zh" || config.locale === "en") return config.locale;
	return config.domain?.includes("larksuite") === true ? "en" : "zh";
}
/**
* Resolve the same defaults for direct callers that bypass Cordis Loader.
* @param config - Serialized configuration with the required credentials.
* @returns Configuration with all schema defaults applied.
*/
function resolveConfig(config) {
	return {
		...config,
		locale: resolveLocale(config),
		sessionScope: config.sessionScope ?? "chat",
		output: config.output ?? "cot",
		busyPolicy: config.busyPolicy ?? "queue",
		showProcess: config.showProcess ?? true,
		attachImages: config.attachImages ?? false,
		hideProcessWhenDone: config.hideProcessWhenDone ?? false,
		showMessageTime: config.showMessageTime ?? true,
		syncSlashCommands: config.syncSlashCommands ?? true,
		gapNoticeMinMs: config.gapNoticeMinMs ?? 3e4,
		chronicleEndpoint: config.chronicleEndpoint ?? "",
		controlPort: config.controlPort ?? 0,
		chronicleSource: config.chronicleSource ?? "lark-bridge",
		briefingFile: config.briefingFile ?? "",
		autoSaveFiles: config.autoSaveFiles ?? true,
		presentBridge: config.presentBridge ?? true,
		announceSubagents: config.announceSubagents ?? true,
		externalMirrorChatId: config.externalMirrorChatId ?? "",
		modelCatalog: config.modelCatalog ?? [],
		onboarding: config.onboarding ?? true,
		denyTools: config.denyTools ?? [...DEFAULT_DENY_TOOLS],
		requireMention: config.requireMention ?? true,
		reactionFeedback: config.reactionFeedback ?? true,
		senderAllowlist: config.senderAllowlist ?? [],
		groupAllowlist: config.groupAllowlist ?? [],
		approvers: config.approvers ?? [],
		autoResumeGoals: config.autoResumeGoals ?? false,
		resumeGoalsOnBoot: config.resumeGoalsOnBoot ?? true,
		resumeGoalsBootDelaySeconds: config.resumeGoalsBootDelaySeconds ?? 8,
		notifyOverdueSchedules: config.notifyOverdueSchedules ?? true,
		overdueScheduleWindowHours: config.overdueScheduleWindowHours ?? 24,
		overdueToleranceMinutes: config.overdueToleranceMinutes ?? 5,
		autoDispatchOverdueSchedules: config.autoDispatchOverdueSchedules ?? false,
		restartCommand: config.restartCommand ?? "",
		approvalReminderMs: config.approvalReminderMs ?? 0,
		notifyOnScheduleDispatch: config.notifyOnScheduleDispatch ?? true,
		outbound: config.outbound,
		tokenPressure: {
			enabled: config.tokenPressure?.enabled ?? true,
			intervalMs: config.tokenPressure?.intervalMs ?? 6e5,
			threshold: config.tokenPressure?.threshold ?? 12e4
		},
		limits: resolveLimits(config.limits)
	};
}
//#endregion
//#region lib/types/sync/settings-store.js
/**
* Cross-profile settings single source for the bridge.
*
* DSH Desktop 2.0.0 keeps a separate `desktop` profile from the `web` profile
* (upstream dsh-desktop#93): sessions and themes already live in the shared
* `~/.dsh` home, but per-profile configuration does not. This store puts the
* bridge's own bot settings into that shared home so both forms read one
* truth, while the host-injected profile configuration stays the boot-time
* base that the shared file overlays.
*
* Two hosts must never corrupt each other (upstream deepseek-harness#1485
* showed concurrent writers destroying shared state), so every write is:
* backup → atomic tmp+rename, and cross-process contention goes through an
* O_EXCL lockfile with stale-lock takeover.
* @module dsh-lark-bridge/sync/settings-store
*/
/** Fields the shared store is allowed to carry. Keep in step with `Config`. */
const SHARED_KEYS = [
	"appId",
	"appSecret",
	"domain",
	"locale",
	"cwd",
	"provider",
	"model"
];
const DIR_NAME = "dsh-lark-bridge";
const FILE_NAME$3 = "settings.json";
const LOCK_NAME = "settings.lock";
const LOCK_STALE_MS = 1e4;
/** Absolute path of the shared sync directory (`$DSH_HOME/dsh-lark-bridge`). */
function syncDir(home) {
	const base = process.env.DSH_SYNC_HOME ?? home ?? process.env.DSH_HOME ?? path.join(os.homedir(), ".dsh");
	return path.join(base, DIR_NAME);
}
/** Absolute path of the shared settings file. */
function settingsFile(home) {
	return path.join(syncDir(home), FILE_NAME$3);
}
/**
* Read the shared settings document, or `{}` when absent/corrupt. A corrupt
* file is quarantined (renamed `.corrupt-<ts>`) rather than trusted or
* silently discarded — the operator can diff it after the fact.
*/
async function readSettings(home) {
	const file = settingsFile(home);
	let raw;
	try {
		raw = await fsp.readFile(file, "utf8");
	} catch {
		return {};
	}
	try {
		const parsed = JSON.parse(raw);
		if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
		return parsed;
	} catch {
		await fsp.rename(file, `${file}.corrupt-${Date.now()}`).catch(() => {});
		return {};
	}
}
/**
* Atomically replace the shared document. Writes go tmp+rename so a reader on
* the other host never sees a torn file; the previous document is kept as a
* timestamped backup for last-writer-wins archaeology.
*/
async function writeSettings(settings, home) {
	const dir = syncDir(home);
	await fsp.mkdir(dir, { recursive: true });
	const file = settingsFile(home);
	const clean = {};
	for (const key of SHARED_KEYS) {
		const value = settings[key];
		if (typeof value === "string" && value !== "") clean[key] = value;
	}
	const payload = `${JSON.stringify(clean, null, 2)}\n`;
	await fsp.copyFile(file, `${file}.bak-${Date.now()}`).catch(() => {});
	const tmp = path.join(dir, `.${FILE_NAME$3}.${process.pid}.tmp`);
	await fsp.writeFile(tmp, payload, { mode: 384 });
	await fsp.rename(tmp, file);
}
/**
* Acquire the directory lock, run `body`, release. Cross-process contention
* resolves by stale takeover: a lock older than {@link LOCK_STALE_MS} belongs
* to a dead writer and is taken over. Same-process re-entry rejects — callers
* serialize their own workflows.
*/
async function withLock(home, body) {
	const dir = syncDir(home);
	await fsp.mkdir(dir, { recursive: true });
	const lock = path.join(dir, LOCK_NAME);
	for (;;) try {
		const fd = fs.openSync(lock, "wx");
		fs.writeSync(fd, JSON.stringify({
			pid: process.pid,
			at: Date.now()
		}));
		fs.closeSync(fd);
		break;
	} catch (err) {
		if (err.code !== "EEXIST") throw err;
		const stat = await fsp.stat(lock).catch(() => null);
		if (stat === null) continue;
		if (Date.now() - stat.mtimeMs > LOCK_STALE_MS) {
			await fsp.unlink(lock).catch(() => {});
			continue;
		}
		await sleep(50);
	}
	try {
		return await body();
	} finally {
		await fsp.unlink(lock).catch(() => {});
	}
}
/**
* Read-modify-write the shared document under the lock. The mutator receives
* the current document and returns the replacement; `undefined` means "leave
* the file alone".
*/
async function updateSettings(home, mutate) {
	return withLock(home, async () => {
		const current = await readSettings(home);
		const next = mutate(current);
		if (next !== void 0) await writeSettings(next, home);
		return next === void 0 ? current : next;
	});
}
/**
* Mask a credential for any UI or log surface: keep the last four characters,
* never the secret itself. Short values collapse entirely.
*/
function maskSecret(value) {
	if (value === void 0 || value === "") return "";
	if (value.length <= 4) return "****";
	return `****${value.slice(-4)}`;
}
function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
//#endregion
//#region lib/types/sync/profile-manifest.js
/**
* Read a dsh profile's plugin manifest. A profile's manifest is its
* `package.json`: `dependencies` are the installed plugin packages and
* `dsh.profile.bundles` the active bundle list — exactly the unit the two
* profile forms (web vs desktop) drift apart on (upstream dsh-desktop#93).
* @module dsh-lark-bridge/sync/profile-manifest
*/
var profile_manifest_exports = /* @__PURE__ */ __exportAll({
	diffManifests: () => diffManifests,
	profilesDir: () => profilesDir,
	readProfileManifest: () => readProfileManifest
});
/** Where dsh keeps profiles inside the harness home. */
function profilesDir(harnessHome) {
	return path.join(harnessHome, "profiles");
}
/**
* Read one profile's manifest. Missing profile (e.g. desktop not installed on
* this host) resolves `null` — a legitimate state the sync surface presents
* as "the other end has no such profile yet", not an error.
*/
async function readProfileManifest(harnessHome, profile) {
	const file = path.join(profilesDir(harnessHome), profile, "package.json");
	let raw;
	try {
		raw = await fsp.readFile(file, "utf8");
	} catch {
		return null;
	}
	let parsed;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return null;
	}
	const stat = await fsp.stat(file).catch(() => null);
	return {
		profile,
		dependencies: parsed.dependencies ?? {},
		bundles: parsed.dsh?.profile?.bundles ?? [],
		mtimeMs: stat?.mtimeMs ?? 0
	};
}
/**
* Diff two manifests from the perspective of "here" adopting "there".
* Bridge-internal packages (cordis runtime, the bridge itself) are excluded:
* they are per-profile machinery, not community plugins a sync should move.
*/
function diffManifests(here, there, options) {
	const exclude = new Set(options?.exclude ?? []);
	const toInstall = [];
	for (const [name, version] of Object.entries(there.dependencies)) {
		if (exclude.has(name)) continue;
		const local = here.dependencies[name];
		if (local === void 0 || local !== version) toInstall.push({
			name,
			version
		});
	}
	const hereBundles = new Set(here.bundles);
	return {
		toInstall,
		bundlesToEnable: there.bundles.filter((bundle) => !hereBundles.has(bundle))
	};
}
//#endregion
//#region lib/types/sync/migrate.js
/**
* Device migration — moving a bridge installation (Feishu credentials, shared
* settings, per-profile plugin lists) from one machine to another. The
* export is a constructed JSON document, so the live state that must never
* travel (peer heartbeats, rotating control tokens, lock files,
* node_modules) is excluded by construction rather than by filtering. See
* docs/design/设计卡_设备迁移与多机.md.
* @module dsh-lark-bridge/sync/migrate
*/
/** Identifies a well-formed migration document. */
const MIGRATION_KIND = "dsh-lark-bridge-migration";
/** Settings keys that are credentials and get masked by default. */
const SECRET_KEYS = ["appSecret"];
/** Collect the export document from live local state. */
async function buildMigration(home, harnessHome, profile, form, options) {
	const settings = await readSettings(home);
	const traveled = {};
	for (const [key, value] of Object.entries(settings)) traveled[key] = SECRET_KEYS.includes(key) && !options?.includeSecrets ? maskSecret(value) : value;
	const wanted = [profile, ...(options?.profiles ?? []).filter((p) => p !== profile)];
	const profiles = {};
	for (const name of wanted) {
		const manifest = await readProfileManifest(harnessHome, name);
		profiles[name] = manifest === null ? {
			dependencies: {},
			bundles: []
		} : {
			dependencies: manifest.dependencies,
			bundles: manifest.bundles
		};
	}
	return {
		kind: MIGRATION_KIND,
		version: 1,
		exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
		from: {
			profile,
			form,
			host: os.hostname()
		},
		settings: traveled,
		profiles,
		notes: { hint: "sessions live under ~/.dsh (upstream-owned); copy that directory to carry them — this file intentionally excludes live state (peers, tokens, node_modules)" }
	};
}
/**
* Resolve the file to import: no argument means the default landing file;
* an argument must be a bare file name inside the sync directory — path
* traversal would turn a chat command into an arbitrary file read.
*/
function resolveMigrationFile(name, home) {
	const dir = syncDir(home);
	if (name === void 0 || name === "") return path.join(dir, "migrate.json");
	if (name.includes("/") || name.includes("\\") || name === "." || name === ".." || path.basename(name) !== name) throw new Error(`非法文件名 \`${name}\`——只允许 sync 目录内的裸文件名`);
	return path.join(dir, name);
}
/** Parse and validate an untrusted document. Throws with a readable reason. */
function validateMigration(parsed) {
	if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("迁移文件不是 JSON 对象");
	const doc = parsed;
	if (doc.kind !== "dsh-lark-bridge-migration") throw new Error(`kind 不是 \`${MIGRATION_KIND}\`——这不是桥的迁移文件`);
	if (doc.version !== 1) throw new Error(`版本 ${String(doc.version)} 不受支持（当前 1）`);
	const from = doc.from;
	if (from === void 0 || typeof from.host !== "string") throw new Error("缺 from.host");
	if (typeof doc.exportedAt !== "string") throw new Error("缺 exportedAt");
	if (doc.settings === null || typeof doc.settings !== "object" || Array.isArray(doc.settings)) throw new Error("settings 段缺失或形状不对");
	if (doc.profiles === null || typeof doc.profiles !== "object" || Array.isArray(doc.profiles)) throw new Error("profiles 段缺失或形状不对");
	return doc;
}
/** Read + validate a migration document from the sync directory. */
async function readMigration(name, home) {
	const file = resolveMigrationFile(name, home);
	let raw;
	try {
		raw = await fsp.readFile(file, "utf8");
	} catch {
		throw new Error(`读不到迁移文件 \`${file}\`——先把旧机 /bot export 的产物放进来`);
	}
	let parsed;
	try {
		parsed = JSON.parse(raw);
	} catch {
		throw new Error("迁移文件不是合法 JSON");
	}
	return validateMigration(parsed);
}
/**
* Plan what importing `imported` means for the local `profile`: packages
* missing locally (or pinned to another version) become `add` steps through
* the upstream CLI; anything already present stays untouched. Reuses the
* plugin-sync plan/apply pipeline so semantics never fork.
*/
function buildImportPlan(local, profile, imported) {
	const steps = [];
	for (const [name, spec] of Object.entries(imported.dependencies)) {
		if (local?.dependencies[name] === spec) continue;
		const pinned = spec.includes("@", 1) ? spec : `${name}@${spec}`;
		steps.push({
			kind: "add",
			profile,
			spec: pinned,
			command: `dsh plugin --profile ${profile} add ${pinned}`
		});
	}
	return {
		steps,
		inSync: Object.keys(local?.dependencies ?? {}).filter((name) => imported.dependencies[name] !== void 0 && !steps.some((step) => step.spec.startsWith(`${name}@`)))
	};
}
/**
* The cross-host reminder text, or null when importing on the same machine.
* Same-Feishu-app double delivery is the one migration mistake that bites
* immediately and confusingly, so the import reply always carries it.
*/
function crossHostWarning(file) {
	if (file.from.host === os.hostname()) return null;
	return `⚠️ 此文件来自 **${file.from.host}**。若旧机的桥仍在运行，请先停掉它——同一个飞书 appId 两台机器同时连接会导致消息双投递、双回复。`;
}
const DEVICE_STATE_NAME = "device-state.json";
/** Absolute path of this machine's device-state file. */
function deviceStateFile(home) {
	return path.join(syncDir(home), DEVICE_STATE_NAME);
}
/** Read this machine's device state, or `{}` when absent/corrupt. */
async function readDeviceState(home) {
	try {
		const parsed = JSON.parse(await fsp.readFile(deviceStateFile(home), "utf8"));
		if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
		return parsed;
	} catch {
		return {};
	}
}
/** Persist this machine's device state. */
async function writeDeviceState(state, home) {
	const file = deviceStateFile(home);
	await fsp.mkdir(path.dirname(file), { recursive: true });
	await fsp.writeFile(file, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}
/**
* A digest of this machine's own identifiers.
*
* Only identifiers that survive a rename belong here. The hostname does
* not: a host that gets renamed — a WSL distribution, a container, a cloud
* instance — would otherwise look like a different machine, and the check
* that follows would re-mint this device's identity and clear the retired
* flag that an operator set on purpose. The stable sources are the machine
* id on Linux (both the systemd one and the dbus one) and the machine guid
* on Windows.
*
* A host with none of those is identified by its hostname, and by nothing
* else: two such hosts that share a name are indistinguishable, which the
* caller has to know when it reads the digest.
* @returns a hex digest, or undefined when the host offers no identifier.
*/
function machineFingerprint() {
	const stable = [];
	for (const file of ["/etc/machine-id", "/var/lib/dbus/machine-id"]) try {
		const value = readFileSync(file, "utf8").trim();
		if (value !== "") stable.push(value);
	} catch {}
	if (stable.length > 0) return createHash("sha256").update(stable.join("\0")).digest("hex").slice(0, 32);
	const host = os.hostname();
	if (host === "") return void 0;
	return createHash("sha256").update(`hostname\u0000${host}`).digest("hex").slice(0, 32);
}
/**
* The digest the fingerprint used to be: the machine id AND the hostname.
*
* It was wrong — a rename changed the digest — but the state file on disk
* may still carry it, and a device that was recorded under the old digest
* is the very same device. A state whose digest matches this one is the
* same machine, so it keeps its identity and its retired flag.
* @returns a hex digest, or undefined when the host offers no identifier.
*/
function legacyMachineFingerprint() {
	const parts = [];
	try {
		parts.push(readFileSync("/etc/machine-id", "utf8").trim());
	} catch {}
	parts.push(os.hostname());
	if (parts.every((part) => part === "")) return void 0;
	return createHash("sha256").update(parts.join("\0")).digest("hex").slice(0, 32);
}
/**
* This machine's stable identity, minted into device-state.json on first
* use. Hostname and pid are NOT identity (both drift); a device keeps its id
* across restarts and form switches, and a NEW machine mints its own — the
* file never travels with a migration (only per-machine state lives there).
*
* A copied state file is the one way that promise breaks, so the state
* carries a digest of the machine it was minted on. When the digest does not
* match, the file belongs to another machine: the identity is re-minted and
* the retired flag goes with it, because a retirement belongs to the machine
* that asked for it.
* @param home - the sync home; defaults to this machine's.
* @param options - an explicit fingerprint, for tests.
* @returns the identity this machine answers with.
*/
async function ensureDeviceId(home, options = {}) {
	const state = await readDeviceState(home);
	const fingerprint = options.fingerprint ?? machineFingerprint();
	const legacy = options.fingerprint === void 0 ? legacyMachineFingerprint() : void 0;
	const deviceName = state.deviceName ?? os.hostname();
	const recorded = state.machineFingerprint;
	const recordedLegacy = state.machineFingerprintLegacy;
	const arrivedFromAnotherMachine = recorded !== void 0 && fingerprint !== void 0 && !(fingerprint !== void 0 && (recorded === fingerprint || recordedLegacy === fingerprint) || legacy !== void 0 && (recorded === legacy || recordedLegacy === legacy));
	if (state.deviceId !== void 0 && !arrivedFromAnotherMachine) {
		const patch = { ...state };
		if (fingerprint !== void 0) {
			if (recorded === void 0) patch.machineFingerprint = fingerprint;
			else if (recorded !== fingerprint) {
				patch.machineFingerprint = fingerprint;
				if (patch.machineFingerprintLegacy === void 0) patch.machineFingerprintLegacy = recorded;
			}
		}
		if (patch.machineFingerprintLegacy === void 0 && legacy !== void 0 && legacy !== patch.machineFingerprint) patch.machineFingerprintLegacy = legacy;
		if (state.machineFingerprint !== patch.machineFingerprint || state.machineFingerprintLegacy !== patch.machineFingerprintLegacy) await writeDeviceState(patch, home);
		return {
			deviceId: state.deviceId,
			deviceName
		};
	}
	const deviceId = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
	const next = {
		...state,
		deviceId,
		deviceName
	};
	if (fingerprint !== void 0) next.machineFingerprint = fingerprint;
	if (legacy !== void 0 && legacy !== fingerprint) next.machineFingerprintLegacy = legacy;
	delete next.retired;
	delete next.retiredAt;
	await writeDeviceState(next, home);
	return {
		deviceId,
		deviceName
	};
}
/** Patch device state in place, preserving unknown/identity fields. */
async function patchDeviceState(patch, home) {
	const next = {
		...await readDeviceState(home),
		...patch
	};
	await writeDeviceState(next, home);
	return next;
}
//#endregion
//#region lib/types/sync/peers.js
/**
* Peer discovery between bridge instances running in different profile forms
* (web vs desktop). Each instance heartbeats into a shared peers document in
* the `~/.dsh` home; entries expire by TTL, so a dead end simply stops
* appearing. Synchronization actions always target one named peer.
* @module dsh-lark-bridge/sync/peers
*/
/** How long a peer entry stays visible without a fresh heartbeat. */
const PEER_TTL_MS = 3e4;
const FILE_NAME$2 = "peers.json";
function peersFile(home) {
	return path.join(syncDir(home), FILE_NAME$2);
}
/** This instance's identity, as it should appear to the other end. */
function selfEntry(form, profile, bridgeVersion, port, token, manifest) {
	return {
		profile,
		form,
		...port === void 0 ? {} : { port },
		pid: process.pid,
		bridgeVersion,
		...token === void 0 ? {} : { token },
		...manifest === void 0 ? {} : { manifest },
		host: os.hostname(),
		ts: Date.now()
	};
}
async function readDocument(home) {
	try {
		const parsed = JSON.parse(await fsp.readFile(peersFile(home), "utf8"));
		if (!Array.isArray(parsed.peers)) return { peers: [] };
		return parsed;
	} catch {
		return { peers: [] };
	}
}
async function writeDocument(home, doc) {
	const dir = syncDir(home);
	await fsp.mkdir(dir, { recursive: true });
	const tmp = path.join(dir, `.${FILE_NAME$2}.${process.pid}.tmp`);
	await fsp.writeFile(tmp, `${JSON.stringify(doc, null, 2)}\n`, { mode: 384 });
	await fsp.rename(tmp, peersFile(home));
}
/**
* Publish this instance's heartbeat and return the other live peers. Both
* sides of the file go through the directory lock so a heartbeat from the
* other host cannot erase ours mid-read; expired entries are pruned on every
* pass.
*/
async function heartbeat(mine, home) {
	return withLock(home, async () => {
		const doc = await readDocument(home);
		const now = Date.now();
		const isSelf = (peer) => peer.profile === mine.profile && peer.pid === mine.pid && peer.host === mine.host;
		const others = doc.peers.filter((peer) => !isSelf(peer)).filter((peer) => now - peer.ts <= PEER_TTL_MS);
		await writeDocument(home, { peers: [...others, {
			...mine,
			ts: now
		}] });
		return others;
	});
}
/**
* Read the currently-live peers without heartbeating. Expired entries are
* pruned as a side effect. Pass the caller's `self` identity (pid + host) to
* take itself out of the listing.
*/
async function listPeers(home, self) {
	return withLock(home, async () => {
		const doc = await readDocument(home);
		const now = Date.now();
		const isSelf = (peer) => self !== void 0 && peer.profile === self.profile && peer.pid === self.pid && peer.host === self.host;
		const alive = doc.peers.filter((peer) => now - peer.ts <= PEER_TTL_MS).filter((peer) => !isSelf(peer));
		if (alive.length !== doc.peers.length) await writeDocument(home, { peers: alive });
		return alive;
	});
}
//#endregion
//#region lib/types/sync/plugin-sync.js
/**
* Plugin-manifest sync between profile forms — the concrete fix for upstream
* dsh-desktop#93 ("conversations survive, plugins don't"). The bridge diffs
* the two profiles' manifests and installs what is missing here, one package
* at a time, through the upstream `dsh plugin` CLI. It never writes a plugin
* tree itself: two hosts writing one tree corrupts workspace session lists
* (deepseek-harness#1485), so installation semantics stay with the CLI that
* owns the profile.
* @module dsh-lark-bridge/sync/plugin-sync
*/
/** Packages that belong to the runtime, not to a chat's plugin taste. */
const DEFAULT_EXCLUDE = [
	"@deepseek-ai/cordis",
	"@deepseek-ai/cordis-plugin-loader",
	"@deepseek-ai/schemastery"
];
/** Build the install plan adopting the peer manifest into this profile. */
function buildSyncPlan(here, there, options) {
	const diff = diffManifests(here, there, { exclude: options?.exclude ?? DEFAULT_EXCLUDE });
	const steps = [];
	for (const pkg of diff.toInstall) {
		const spec = `${pkg.name}@${pkg.version}`;
		steps.push({
			kind: "add",
			profile: here.profile,
			spec,
			command: `dsh plugin --profile ${here.profile} add ${spec}`
		});
	}
	for (const bundle of diff.bundlesToEnable) if (here.dependencies[bundle] !== void 0) steps.push({
		kind: "enable",
		profile: here.profile,
		bundle
	});
	const installing = new Set(diff.toInstall.map((pkg) => pkg.name));
	return {
		steps,
		inSync: Object.keys(here.dependencies).filter((name) => there.dependencies[name] !== void 0 && !installing.has(name) && !(options?.exclude ?? DEFAULT_EXCLUDE).includes(name))
	};
}
/**
* Execute a plan's `add` steps through the upstream CLI. `runCommand` is
* injected so tests never touch a real dsh; production passes a child-process
* runner. Enable steps are returned unexecuted — bundling an existing package
* changes agent behavior materially and belongs to an explicit human choice,
* not to a sync sweep.
*/
async function applySyncPlan(plan, runCommand) {
	const result = {
		ran: [],
		skipped: [],
		failures: []
	};
	for (const step of plan.steps) {
		if (step.kind !== "add") {
			result.skipped.push(step);
			continue;
		}
		try {
			await runCommand(step.command);
			result.ran.push(step);
		} catch (err) {
			result.failures.push({
				step,
				error: err instanceof Error ? err.message : String(err)
			});
		}
	}
	return result;
}
//#endregion
//#region lib/types/sync/control-api.js
/**
* Localhost-only control API for cross-instance sync. Each bridge instance
* serves its health, its profile manifest, and a manifest diff to the peer
* instance; every request must carry the instance's boot token as a bearer.
* The token rotates each boot and travels through the shared peers document
* (`peers.json`), which lives in the user-owned `~/.dsh` home — so the trust
* boundary is "local user", matching the threat model of a developer machine
* and the one-time-token pattern upstream introduced for the web UI in 0.1.2.
* @module dsh-lark-bridge/sync/control-api
*/
/**
* Start the control API bound to 127.0.0.1. Rejects requests lacking the
* exact bearer token; everything it serves is read-only in this iteration.
*/
function startControlApi(state, token, requestedPort) {
	const server = http.createServer((req, res) => {
		handle(req, res, state, token).catch(() => {
			res.statusCode = 500;
			res.end("{\"error\":\"internal\"}");
		});
	});
	return new Promise((resolve, reject) => {
		server.once("error", reject);
		server.listen(requestedPort ?? 0, "127.0.0.1", () => {
			resolve({
				port: server.address().port,
				close: () => new Promise((done) => server.close(() => done()))
			});
		});
	});
}
async function handle(req, res, state, token) {
	if ((req.headers.authorization ?? "") !== `Bearer ${token}`) {
		res.statusCode = 401;
		res.end("{\"error\":\"unauthorized\"}");
		return;
	}
	const url = new URL(req.url ?? "/", "http://127.0.0.1");
	if (req.method === "GET" && url.pathname === "/control/health") {
		res.setHeader("content-type", "application/json");
		res.end(JSON.stringify({
			profile: state.profile,
			form: state.form,
			bridgeVersion: state.bridgeVersion,
			pid: process.pid
		}));
		return;
	}
	if (req.method === "GET" && url.pathname === "/control/manifest") {
		res.setHeader("content-type", "application/json");
		res.end(JSON.stringify(await state.manifest()));
		return;
	}
	res.statusCode = 404;
	res.end("{\"error\":\"not_found\"}");
}
/** Fetch a peer's manifest over its control API. */
async function fetchPeerManifest(port, token, timeoutMs = 1e4) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const res = await fetch(`http://127.0.0.1:${port}/control/manifest`, {
			headers: { authorization: `Bearer ${token}` },
			signal: controller.signal
		});
		if (!res.ok) return null;
		return await res.json();
	} catch {
		return null;
	} finally {
		clearTimeout(timer);
	}
}
//#endregion
//#region lib/types/sync/accounts-store.js
/**
* Named Feishu-account book for the bridge (`/bot account`).
*
* Switching accounts means swapping the Feishu自建应用 the bridge connects
* as — distinct appId/appSecret pairs the operator keeps side by side (a
* private app, a test app, a second identity). The book stores the pairs
* under memorable names in the shared sync directory, so every form on the
* machine sees the same roster and `/bot account use` is one command instead
* of two error-prone `/bot set` calls with a pasted secret.
*
* The file is credentials at rest: same handling as settings.json — atomic
* tmp+rename writes, posix 600, secrets masked in every reply.
* @module dsh-lark-bridge/sync/accounts-store
*/
/** Absolute path of the shared account book. */
function accountsFile(home) {
	return syncDir(home) + "/accounts.json";
}
/** Read the book, or an empty one when absent/corrupt. */
async function readAccounts(home) {
	try {
		const raw = await fsp.readFile(accountsFile(home), "utf8");
		const parsed = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null || typeof parsed.accounts !== "object" || parsed.accounts === null) return { accounts: {} };
		return {
			active: parsed.active,
			accounts: parsed.accounts
		};
	} catch {
		return { accounts: {} };
	}
}
/** Atomic write (tmp+rename) of the whole book. */
async function writeAccounts(book, home) {
	const file = accountsFile(home);
	await fsp.mkdir(syncDir(home), { recursive: true });
	const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
	await fsp.writeFile(tmp, JSON.stringify(book, null, 2) + "\n", { mode: 384 });
	await fsp.rename(tmp, file);
}
//#endregion
//#region lib/types/account-card.js
/**
* The interactive account-switcher card for `/bot account`.
*
* Text commands make the operator paste names; a card makes switching two
* taps: every saved account renders with 使用 / 忘记 buttons, and the click
* value rides back through the cardAction event. The value payload is
* namespaced (`kind`) so foreign card actions parse to undefined, and every
* human-readable string rides `plain_text` so nothing can inject card markup
* (the same rule as the question cards).
* @module dsh-lark-bridge/account-card
*/
/** The button value namespace — every account-card button carries it. */
const ACCOUNT_ACTION = "bot-account";
/**
* Build the account-switcher card. Cap the roster at eight entries — beyond
* that the card is a scroll pit and `/bot account save` curation is the
* better fix.
*/
function buildAccountCard(data) {
	const elements = [];
	if (data.hint !== void 0 && data.hint !== "") elements.push({
		tag: "div",
		text: {
			tag: "plain_text",
			content: data.hint
		}
	});
	for (const entry of data.entries.slice(0, 8)) {
		const flag = entry.active ? "🎖 当前" : "";
		elements.push({
			tag: "div",
			text: {
				tag: "plain_text",
				content: `**${entry.name}** \`${entry.maskedAppId}\`${entry.savedAt === void 0 ? "" : ` · ${entry.savedAt}`}${flag}`
			}
		});
		elements.push({
			tag: "action",
			actions: [{
				tag: "button",
				text: {
					tag: "plain_text",
					content: "✅ 使用"
				},
				type: entry.active ? "default" : "primary",
				value: {
					kind: ACCOUNT_ACTION,
					act: "use",
					name: entry.name
				}
			}, {
				tag: "button",
				text: {
					tag: "plain_text",
					content: "🗑 忘记"
				},
				type: "default",
				value: {
					kind: ACCOUNT_ACTION,
					act: "forget",
					name: entry.name
				}
			}]
		});
	}
	return {
		config: { wide_screen_mode: true },
		header: {
			template: "blue",
			title: {
				tag: "plain_text",
				content: "飞书账号库"
			}
		},
		elements
	};
}
/**
* Narrow an arbitrary card-action value to this card's payload. Foreign
* values (approval clicks, question answers, goal cards) parse to undefined.
*/
function accountCardValue(value) {
	if (typeof value !== "object" || value === null) return void 0;
	const raw = value;
	if (raw.kind !== "bot-account") return void 0;
	if (raw.act !== "use" && raw.act !== "forget") return void 0;
	if (typeof raw.name !== "string" || raw.name === "") return void 0;
	return {
		act: raw.act,
		name: raw.name
	};
}
//#endregion
//#region lib/types/sync/feishu-cloud.js
/**
* Feishu drive (v1) as the cross-machine carrier: the app's own cloud space
* is the natural transfer point for migration files and the arbitration
* record — same credentials the bridge already holds, an isolation boundary
* the platform enforces, and no manual copying between machines. Token is
* cached until shortly before expiry; every call goes through the injected
* fetch so tests run without network.
* @module dsh-lark-bridge/sync/feishu-cloud
*/
const TOKEN_SAFETY_MS = 6e4;
/**
* Deadline for every drive/auth call made here.
*
* This class is read on the inbound message path (the arbitration record is
* fetched per message, cached for a minute), and `fetch` has no default
* deadline. A request that stalls without one parks the inbound handler
* forever: the message is acknowledged with a reaction and then nothing
* happens — no reply, no error, no log — until the process is restarted.
* Bounding every call here keeps a stalled carrier from wedging the channel.
*/
const CLOUD_TIMEOUT_MS = 15e3;
/** Drive-backed JSON storage scoped to the app's own root folder. */
var FeishuCloud = class {
	creds;
	token;
	rootToken;
	fetchImpl;
	constructor(creds, fetchImpl = fetch) {
		this.creds = creds;
		this.fetchImpl = (url, init = {}) => fetchImpl(url, {
			...init,
			signal: AbortSignal.timeout(CLOUD_TIMEOUT_MS)
		});
	}
	origin() {
		return (this.creds.domain ?? "https://open.feishu.cn").replace(/\/$/, "");
	}
	/** Mint (or reuse) a tenant_access_token. */
	async getToken() {
		if (this.token && Date.now() < this.token.expiresAt) return this.token.value;
		const data = await (await this.fetchImpl(`${this.origin()}/open-apis/auth/v3/tenant_access_token/internal`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				app_id: this.creds.appId,
				app_secret: this.creds.appSecret
			})
		})).json();
		if (data.code !== 0 || !data.tenant_access_token) throw new Error(`飞书 token 获取失败(${data.code}): ${data.msg ?? "unknown"}`);
		this.token = {
			value: data.tenant_access_token,
			expiresAt: Date.now() + (data.expire ?? 7200) * 1e3 - TOKEN_SAFETY_MS
		};
		return this.token.value;
	}
	/**
	* The app's own bot profile — the display name a human sees in the Feishu
	* chat header. Fleet UX depends on it: several endpoints (and even several
	* deployments) share or echo app names, so the model's self-description and
	* the first-contact guide quote this name instead of guessing.
	*/
	async botInfo() {
		const token = await this.getToken();
		const data = await (await this.fetchImpl(`${this.origin()}/open-apis/bot/v3/info`, { headers: { Authorization: `Bearer ${token}` } })).json();
		if (data.code !== 0 || data.bot?.app_name === void 0) throw new Error(`飞书 bot 信息获取失败(${data.code}): ${data.msg ?? "unknown"}`);
		return {
			name: data.bot.app_name,
			active: data.bot.activate_status === 2
		};
	}
	/** The app's own drive root folder — files land here unless told otherwise. */
	async rootFolder() {
		if (this.rootToken) return this.rootToken;
		const token = await this.getToken();
		const data = await (await this.fetchImpl(`${this.origin()}/open-apis/drive/explorer/v2/root_folder/meta`, { headers: { Authorization: `Bearer ${token}` } })).json();
		const folder = data.data?.token;
		if (data.code !== 0 || !folder) throw new Error(`飞书根目录获取失败(${data.code}): ${data.msg ?? "unknown"}`);
		this.rootToken = folder;
		return folder;
	}
	/** Upload one text file. Returns its drive file token. */
	async upload(fileName, content, folderToken) {
		const token = await this.getToken();
		const folder = folderToken ?? await this.rootFolder();
		const bytes = Buffer.from(content, "utf8");
		const form = new FormData();
		form.append("file_name", fileName);
		form.append("parent_type", "explorer");
		form.append("parent_node", folder);
		form.append("size", String(bytes.length));
		form.append("file", new Blob([bytes]), fileName);
		const data = await (await this.fetchImpl(`${this.origin()}/open-apis/drive/v1/files/upload_all`, {
			method: "POST",
			headers: { Authorization: `Bearer ${token}` },
			body: form
		})).json();
		const fileToken = data.data?.file_token;
		if (data.code !== 0 || !fileToken) throw new Error(`飞书上传失败(${data.code}): ${data.msg ?? "unknown"}`);
		return fileToken;
	}
	/** List the app's root folder: name → token + modified time (ms). */
	async list() {
		const token = await this.getToken();
		const folder = await this.rootFolder();
		const out = [];
		let pageToken;
		for (;;) {
			const url = new URL(`${this.origin()}/open-apis/drive/v1/files`);
			url.searchParams.set("folder_token", folder);
			url.searchParams.set("page_size", "200");
			if (pageToken !== void 0) url.searchParams.set("page_token", pageToken);
			const data = await (await this.fetchImpl(url.toString(), { headers: { Authorization: `Bearer ${token}` } })).json();
			if (data.code !== 0) throw new Error(`飞书列目录失败(${data.code}): ${data.msg ?? "unknown"}`);
			for (const file of data.data?.files ?? []) if (file.token !== void 0) out.push({
				name: file.name ?? "",
				token: file.token,
				modifiedMs: Number(file.modified_time ?? 0)
			});
			pageToken = data.data?.next_page_token;
			if (pageToken === void 0 || pageToken === "") break;
		}
		return out;
	}
	/**
	* Chat messages created inside `[startMs, endMs]`, oldest first.
	*
	* The long connection has no cursor, so a message sent while it is down
	* never reaches the bridge — but it does exist on the server. Reading it
	* back is what turns "a gap happened, maybe something was lost" into "N user
	* messages were lost". Bounded to `maxPages` (50 per page) so a very long
	* outage cannot hold the reconnect path in a paging loop; the caller only
	* needs to know whether anything was lost, not the exact transcript.
	* @param chatId - chat to read.
	* @param startMs - window start, inclusive, in ms.
	* @param endMs - window end, inclusive, in ms.
	* @param maxPages - page cap (50 messages per page).
	* @returns the messages in the window, in send order.
	*/
	async listMessages(chatId, startMs, endMs, maxPages = 5) {
		const token = await this.getToken();
		const out = [];
		let pageToken;
		for (let page = 0; page < maxPages; page += 1) {
			const url = new URL(`${this.origin()}/open-apis/im/v1/messages`);
			url.searchParams.set("container_id_type", "chat");
			url.searchParams.set("container_id", chatId);
			url.searchParams.set("start_time", String(Math.floor(startMs / 1e3)));
			url.searchParams.set("end_time", String(Math.ceil(endMs / 1e3)));
			url.searchParams.set("sort_type", "ByCreateTimeAsc");
			url.searchParams.set("page_size", "50");
			if (pageToken !== void 0) url.searchParams.set("page_token", pageToken);
			const data = await (await this.fetchImpl(url.toString(), { headers: { Authorization: `Bearer ${token}` } })).json();
			if (data.code !== 0) throw new Error(`飞书消息历史读取失败(${data.code}): ${data.msg ?? "unknown"}`);
			for (const item of data.data?.items ?? []) {
				if (item.message_id === void 0) continue;
				out.push({
					messageId: item.message_id,
					senderType: item.sender?.sender_type ?? "",
					createTimeMs: Number(item.create_time ?? 0),
					msgType: item.msg_type ?? ""
				});
			}
			pageToken = data.data?.page_token;
			if (data.data?.has_more !== true || pageToken === void 0 || pageToken === "") break;
		}
		return out;
	}
	/** Download one file's text by token. */
	async download(fileToken) {
		const token = await this.getToken();
		const res = await this.fetchImpl(`${this.origin()}/open-apis/drive/v1/files/${fileToken}/download`, { headers: { Authorization: `Bearer ${token}` } });
		if (res.status !== 200) throw new Error(`飞书下载失败: HTTP ${res.status}`);
		return res.text();
	}
	/** Delete one file by token (best effort by caller). */
	async remove(fileToken) {
		const token = await this.getToken();
		const data = await (await this.fetchImpl(`${this.origin()}/open-apis/drive/v1/files/${fileToken}?type=file`, {
			method: "DELETE",
			headers: { Authorization: `Bearer ${token}` }
		})).json();
		if (data.code !== 0) throw new Error(`飞书删除失败(${data.code}): ${data.msg ?? "unknown"}`);
	}
	/** Upsert-by-name: upload fresh, then retire the old version of that name. */
	async putJson(name, content) {
		const previous = (await this.list()).filter((file) => file.name === name);
		await this.upload(name, content);
		for (const old of previous) await this.remove(old.token).catch(() => {});
	}
	/** Fetch the newest file with this name, or null when absent. */
	async getJson(name) {
		const matches = (await this.list()).filter((file) => file.name === name).sort((a, b) => b.modifiedMs - a.modifiedMs);
		if (matches.length === 0) return null;
		return this.download(matches[0].token);
	}
	/** Remove every file with this name (used before a clean re-put). */
	async removeByName(name) {
		for (const file of await this.list()) if (file.name === name) await this.remove(file.token).catch(() => {});
	}
};
//#endregion
//#region lib/types/sync/bot-command.js
/**
* The `/bot` command: bridge identity, cross-form settings, and plugin sync —
* the chat-facing surface of the dual-end sync feature (see
* docs/design/设计卡_双端设置与同步.md). Text-first, matching the bridge's
* other control commands; every mutating subcommand echoes masked secrets.
* @module dsh-lark-bridge/sync/bot-command
*/
var bot_command_exports = /* @__PURE__ */ __exportAll({
	CLOUD_ARBITRATION_NAME: () => CLOUD_ARBITRATION_NAME,
	CLOUD_MIGRATION_NAME: () => CLOUD_MIGRATION_NAME,
	PRESENCE_INTERVAL_MS: () => PRESENCE_INTERVAL_MS,
	PRESENCE_TIMEOUT_MS: () => PRESENCE_TIMEOUT_MS,
	accountForgetByName: () => accountForgetByName,
	accountUseByName: () => accountUseByName,
	arbitrationActiveKey: () => arbitrationActiveKey,
	arbitrationForInbound: () => arbitrationForInbound,
	claimIfActiveStale: () => claimIfActiveStale,
	endpointKey: () => endpointKey,
	getSyncContext: () => getSyncContext,
	isActiveEndpoint: () => isActiveEndpoint,
	readCloudArbitration: () => readCloudArbitration,
	renewPresence: () => renewPresence,
	runBotCommand: () => runBotCommand,
	setSyncContext: () => setSyncContext
});
/** Fixed cloud-slot names (one slot, refreshed on every write). */
const CLOUD_MIGRATION_NAME = "dsh-lark-bridge-migrate.json";
const CLOUD_ARBITRATION_NAME = "dsh-lark-bridge-arbitration.json";
/**
* The presence-ledger key for one endpoint: device + form + profile. Same
* machine, two forms, two keys — that distinction is the whole point.
*/
function endpointKey(deviceId, form, profile) {
	return `${deviceId}:${form}:${profile}`;
}
/**
* Which ledger key the active slot answers as. Current documents carry it
* verbatim; pre-0.7 documents only record the machine and its form, so the
* derived key reconstructs the endpoint that wrote them.
*/
function arbitrationActiveKey(arbitration) {
	if (typeof arbitration.activeEndpoint === "string") return arbitration.activeEndpoint;
	return endpointKey(arbitration.activeDeviceId, arbitration.form ?? "web", arbitration.profile ?? "web");
}
/**
* True when THIS endpoint (device + form + profile) owns the active slot.
* Pre-0.7 documents fall back to machine + recorded form: their writer was
* one endpoint, so the endpoint matching that form inherits the slot and the
* same machine's other form correctly stands down instead of double replying.
*/
function isActiveEndpoint(arbitration, deviceId, form, profile) {
	if (typeof arbitration.activeEndpoint === "string") return arbitration.activeEndpoint === endpointKey(deviceId, form, profile);
	return arbitration.activeDeviceId === deviceId && (arbitration.form ?? form) === form;
}
/** A machine counts as offline after this much silence (2 renewal periods + slack). */
const PRESENCE_TIMEOUT_MS = 18e4;
/** Helper: a cloud client when credentials exist. */
function cloudOf(ctx) {
	if (ctx.cloud !== void 0) return ctx.cloud;
	if (ctx.credentials === void 0) return null;
	return new FeishuCloud(ctx.credentials);
}
/**
* Claim the active slot in the cloud arbitration file. Best-effort: without
* credentials or offline, activation still applies locally and the reply
* says so — a machine must never become un-activatable because the carrier
* is down (prefer double replies over a silent fleet).
*/
async function publishArbitration(ctx) {
	const cloud = cloudOf(ctx);
	if (cloud === null) return "（未绑定飞书凭证——云端仲裁未写入，仅本机生效）";
	try {
		const identity = await ensureDeviceId(ctx.home);
		const previous = await readCloudArbitration(ctx);
		const key = endpointKey(identity.deviceId, ctx.form, ctx.profile);
		const entry = {
			name: identity.deviceName,
			form: ctx.form,
			profile: ctx.profile,
			version: ctx.bridgeVersion,
			lastSeen: Date.now()
		};
		const arbitration = {
			activeDeviceId: identity.deviceId,
			activeName: identity.deviceName,
			form: ctx.form,
			profile: ctx.profile,
			activeEndpoint: key,
			updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
			devices: {
				...previous?.devices,
				[key]: entry
			}
		};
		await cloud.putJson(CLOUD_ARBITRATION_NAME, JSON.stringify(arbitration, null, 2));
		return "（云端仲裁已更新：其它端将退避）";
	} catch (error) {
		return `（云端仲裁写入失败：${error instanceof Error ? error.message : String(error)}——仅本机生效）`;
	}
}
/** Read the cloud arbitration file, null when absent/unavailable. */
async function readCloudArbitration(ctx) {
	const cloud = cloudOf(ctx);
	if (cloud === null) return null;
	try {
		const raw = await cloud.getJson(CLOUD_ARBITRATION_NAME);
		if (raw === null) return null;
		const parsed = JSON.parse(raw);
		return typeof parsed.activeDeviceId === "string" ? parsed : null;
	} catch {
		return null;
	}
}
/**
* Inbound-path arbitration lookup: cached for a minute so a busy chat never
* turns into a drive API per message, and unavailable (null) when there are
* no credentials or the carrier is down — absence never blocks replying
* (prefer double replies over a silent fleet).
*/
let inboundArbitrationCache;
async function arbitrationForInbound() {
	if (inboundArbitrationCache !== void 0 && Date.now() - inboundArbitrationCache.at < 6e4) return inboundArbitrationCache.value;
	const ctx = activeContext;
	const value = ctx === void 0 ? null : await readCloudArbitration(ctx);
	inboundArbitrationCache = {
		value,
		at: Date.now()
	};
	return value;
}
let activeContext;
/**
* Publish the runtime-built sync context. The bridge's command dispatcher
* reads it via {@link getSyncContext}; the module-singleton pattern matches
* `setRestartScheduler` in commands.ts.
*/
function setSyncContext(context) {
	activeContext = context;
}
/** The runtime-published sync context, when the runtime wired one. */
function getSyncContext() {
	return activeContext;
}
/** The subcommands `/bot` accepts. */
const SUBCOMMANDS = /* @__PURE__ */ new Set([
	"set",
	"unset",
	"peers",
	"sync-plugins",
	"export",
	"import",
	"devices",
	"retire",
	"activate",
	"name",
	"account"
]);
/**
* Handle `/bot [subcommand …]`. Returns the reply for the chat; every secret
* is masked before it leaves this module.
*/
async function runBotCommand(line, ctx) {
	const [sub, ...rest] = line.slice(4).trim().split(/\s+/);
	const subcommand = sub ?? "";
	if (subcommand === "") return statusReply(ctx);
	if (subcommand === "set") return setReply(ctx, rest);
	if (subcommand === "unset") return unsetReply(ctx, rest);
	if (subcommand === "peers") return peersReply(ctx);
	if (subcommand === "sync-plugins") return syncPluginsReply(ctx, rest);
	if (subcommand === "export") return exportReply(ctx, rest);
	if (subcommand === "import") return importReply(ctx, rest);
	if (subcommand === "devices") return devicesReply(ctx);
	if (subcommand === "retire") return retireReply(ctx);
	if (subcommand === "activate") return activateReply(ctx);
	if (subcommand === "name") return nameReply(ctx, rest);
	if (subcommand === "account") return accountReply(ctx, rest);
	return {
		reply: `⚠️ 未知子命令 \`${subcommand}\`。可用：${[...SUBCOMMANDS].map((s) => `\`${s}\``).join(" / ")}（无参数 = 状态面板）`,
		resolved: false
	};
}
async function statusReply(ctx) {
	const peers = await listPeers(ctx.home);
	const settings = await readSettings(ctx.home);
	const sharedKeys = Object.keys(settings);
	const peerRows = peers.length === 0 ? "（无其他端在线——对端桥未运行或未装本插件）" : peers.map((p) => {
		const age = Math.round((Date.now() - p.ts) / 1e3);
		return `- **${p.profile}**（${p.form}）v${p.bridgeVersion} @ ${p.host}${p.port === void 0 ? "" : ` :${p.port}`}（心跳 ${age}s 前）`;
	}).join("\n");
	const settingRows = sharedKeys.length === 0 ? "（共享设置为空——双端配置尚未建立）" : sharedKeys.map((key) => {
		const value = settings[key] ?? "";
		return `- ${key}: \`${key.toLowerCase().includes("secret") || key.toLowerCase().includes("appid") ? maskSecret(value) : value}\``;
	}).join("\n");
	return {
		reply: [
			`**桥 · 双端状态**`,
			`- 本端：**${ctx.profile}**（${ctx.form}）v${ctx.bridgeVersion}`,
			`- 在线对端（${PEER_TTL_MS / 1e3}s 心跳窗口）：`,
			peerRows,
			`- 共享设置（${syncDirHint()}）：`,
			settingRows,
			"",
			"子命令：`/bot set <key> <value>` / `/bot unset <key>` / `/bot peers` / `/bot sync-plugins [apply]` / `/bot account [save|use|forget <名字>]` / `/bot export [include-secrets]` / `/bot import [file] [apply]`"
		].join("\n"),
		resolved: true
	};
}
async function setReply(ctx, rest) {
	const [key, value] = [rest[0], rest.slice(1).join(" ")];
	if (key === void 0 || value === "") return {
		reply: `⚠️ 格式：\`/bot set <key> <value>\`。可设键：${SHARED_KEYS.map((k) => `\`${k}\``).join(" / ")}`,
		resolved: false
	};
	if (!isSharedKey(key)) return {
		reply: `⚠️ \` ${key} \` 不是可共享键。可用：${SHARED_KEYS.map((k) => `\`${k}\``).join(" / ")}`,
		resolved: false
	};
	const next = await updateSettings(ctx.home, (current) => ({
		...current,
		[key]: value
	}));
	const transport = key === "appId" || key === "appSecret" || key === "domain";
	return {
		reply: [
			`✅ \`${key}\` 已写入共享设置（\`${key.toLowerCase().includes("secret") || key.toLowerCase().includes("appid") ? maskSecret(value) : value}\`）。`,
			transport ? "⚠️ 该字段影响飞书连接——两端桥在下次重启/重连后生效。" : "其他端在下次读取时自动生效。",
			`当前共 ${Object.keys(next).length} 个共享键。`
		].join("\n"),
		resolved: true
	};
}
async function unsetReply(ctx, rest) {
	const key = rest[0];
	if (key === void 0 || !isSharedKey(key)) return {
		reply: `⚠️ 格式：\`/bot unset <key>\`。可用：${SHARED_KEYS.map((k) => `\`${k}\``).join(" / ")}`,
		resolved: false
	};
	await updateSettings(ctx.home, (current) => {
		if (!(key in current)) return void 0;
		const next = { ...current };
		delete next[key];
		return next;
	});
	return {
		reply: `✅ \`${key}\` 已从共享设置移除（本端 profile 注入值将重新生效）。`,
		resolved: true
	};
}
async function peersReply(ctx) {
	const peers = await heartbeat(selfEntry(ctx.form, ctx.profile, ctx.bridgeVersion, ctx.controlPort, ctx.controlToken), ctx.home);
	if (peers.length === 0) return {
		reply: "**在线对端**：无。对端装桥并运行后，30s 内会出现在这里。",
		resolved: true
	};
	return {
		reply: `**在线对端**\n${peers.map((p) => `- **${p.profile}**（${p.form}）v${p.bridgeVersion} @ ${p.host}${p.port === void 0 ? "" : ` :${p.port}`}${p.token === void 0 ? "" : " 🔑"}`).join("\n")}`,
		resolved: true
	};
}
async function syncPluginsReply(ctx, rest) {
	const apply = rest.includes("apply");
	const peers = await heartbeat(selfEntry(ctx.form, ctx.profile, ctx.bridgeVersion, ctx.controlPort, ctx.controlToken), ctx.home);
	const peer = peers.find((p) => p.manifest !== void 0) ?? peers.find((p) => p.port !== void 0 && p.token !== void 0) ?? peers[0];
	if (peer === void 0) return {
		reply: "⚠️ 无在线对端可同步。对端桥需运行且通过心跳互见。",
		resolved: false
	};
	let there = peer.manifest === void 0 ? null : {
		...peer.manifest,
		mtimeMs: peer.ts
	};
	if (there === null) {
		if (peer.port === void 0 || peer.token === void 0) return {
			reply: `⚠️ 对端 **${peer.profile}** 既无带内清单也未暴露 control API，无法同步。`,
			resolved: false
		};
		there = await fetchPeerManifest(peer.port, peer.token);
	}
	if (there === null) return {
		reply: `⚠️ 对端 **${peer.profile}** 的 control API 不可达（:${peer.port}）。`,
		resolved: false
	};
	const here = await readProfileManifest(ctx.harnessHome ?? defaultHarnessHome(), ctx.profile);
	if (here === null) return {
		reply: `⚠️ 本端 profile \`${ctx.profile}\` 的 package.json 不存在于 ${ctx.harnessHome ?? "~/.dsh"}。`,
		resolved: false
	};
	const plan = buildSyncPlan(here, there);
	if (plan.steps.length === 0) return {
		reply: `✅ 与 **${peer.profile}** 的插件清单已一致（共享 ${plan.inSync.length} 个包）。`,
		resolved: true
	};
	const stepRows = plan.steps.map((step) => step.kind === "add" ? `- 安装 \`${step.spec}\`（\`${step.command}\`）` : `- 启用 bundle \`${step.bundle}\`（已装未启用——需人工确认）`);
	if (!apply) return {
		reply: [
			`**同步预览（dry-run）**：从 **${peer.profile}** 采纳 ${plan.steps.length} 项变更：`,
			...stepRows,
			"",
			`确认执行请发：\`/bot sync-plugins apply\``
		].join("\n"),
		resolved: true
	};
	const result = await applySyncPlan(plan, ctx.runCommand ?? defaultRunner);
	return {
		reply: [
			`**同步执行完毕**：成功 ${result.ran.length}，跳过 ${result.skipped.length}，失败 ${result.failures.length}`,
			...result.ran.map((s) => `✅ ${s.spec}`),
			...result.skipped.map((s) => `⏸ \`${s.bundle}\`（已装未启用，请人工确认）`),
			...result.failures.map((f) => `⚠️ ${f.step.spec}：${f.error}`)
		].join("\n"),
		resolved: true
	};
}
/**
* `/bot export [include-secrets]` — collect the movable state (shared
* settings + per-profile plugin lists) into a single JSON file in the sync
* directory. Credentials are masked unless explicitly included; live state
* (peers, tokens, node_modules) never enters the document by construction.
*/
async function exportReply(ctx, rest) {
	const includeSecrets = rest.includes("include-secrets");
	const toFeishu = rest.includes("--to-feishu");
	const harnessHome = ctx.harnessHome ?? defaultHarnessHome();
	const file = await buildMigration(ctx.home, harnessHome, ctx.profile, ctx.form, { includeSecrets });
	const json = `${JSON.stringify(file, null, 2)}\n`;
	const lines = [];
	if (toFeishu) {
		const cloud = cloudOf(ctx);
		if (cloud === null) return {
			reply: "⚠️ 云端通道需要已绑定的飞书凭证（`/bot set appId` / `set appSecret` 后重试）。",
			resolved: false
		};
		try {
			await cloud.putJson(CLOUD_MIGRATION_NAME, json);
		} catch (error) {
			return {
				reply: `⚠️ 上传飞书云空间失败：${error instanceof Error ? error.message : String(error)}`,
				resolved: false
			};
		}
		lines.push(`**迁移文件已上传飞书云空间**：\`${CLOUD_MIGRATION_NAME}\`（app 隔离，仅本应用可见）`);
		lines.push("新机上发 `/bot import --from-feishu` 即可拉取。");
	} else {
		const target = resolveMigrationFile("migrate.json", ctx.home);
		await fsp.mkdir(path.dirname(target), { recursive: true });
		await fsp.writeFile(target, json, "utf8");
		lines.push(`**迁移文件已导出**：\`${target}\``, "新机上放到同路径后 `/bot import`。");
	}
	const profileRows = Object.entries(file.profiles).map(([name, p]) => `- profile \`${name}\`：${Object.keys(p.dependencies).length} 个包，${p.bundles.length} 个 bundle`);
	lines.push(`- 共享设置 ${Object.keys(file.settings).length} 个键${includeSecrets ? "" : "（凭证已掩码）"}`, ...profileRows);
	lines.push("", includeSecrets ? "⚠️ 此文件**含明文凭证**——只经可信渠道带到新机，导入后建议删除。" : "导入端需重新 `/bot set appSecret <值>`（掩码值不会被导入）。");
	lines.push("会话历史在 `~/.dsh`（上游管理）——整目录拷贝即可带走，本文件不含。");
	return {
		reply: lines.join("\n"),
		resolved: true
	};
}
/**
* `/bot import [file] [apply]` — restore from a migration file. Preview by
* default (settings to write + plugin plan + cross-host double-delivery
* warning); `apply` executes. Masked secret values are never written — the
* operator re-enters them via `/bot set`.
*/
async function importReply(ctx, rest) {
	const apply = rest.includes("apply");
	const fromFeishu = rest.includes("--from-feishu");
	const nameArg = rest.find((token) => token !== "apply" && token !== "--from-feishu");
	let file;
	let origin;
	if (fromFeishu) {
		const cloud = cloudOf(ctx);
		if (cloud === null) return {
			reply: "⚠️ 云端通道需要已绑定的飞书凭证。",
			resolved: false
		};
		try {
			const raw = await cloud.getJson(CLOUD_MIGRATION_NAME);
			if (raw === null) return {
				reply: `⚠️ 云空间里还没有 \`${CLOUD_MIGRATION_NAME}\`——先在旧机 \`/bot export --to-feishu\`。`,
				resolved: false
			};
			file = validateMigration(JSON.parse(raw));
			origin = `飞书云空间（来自 **${file.from.host}**）`;
		} catch (error) {
			return {
				reply: `⚠️ 云端拉取失败：${error instanceof Error ? error.message : String(error)}`,
				resolved: false
			};
		}
	} else try {
		file = await readMigration(nameArg, ctx.home);
		origin = `本地文件（来自 **${file.from.host}**）`;
	} catch (error) {
		return {
			reply: `⚠️ ${error instanceof Error ? error.message : String(error)}`,
			resolved: false
		};
	}
	return importFromFile(ctx, file, apply, fromFeishu ? void 0 : nameArg, origin);
}
/** Shared import pipeline: preview or apply a validated migration document. */
async function importFromFile(ctx, file, apply, nameArg, origin) {
	const warning = crossHostWarning(file);
	const writable = {};
	const reenter = [];
	for (const [key, value] of Object.entries(file.settings)) {
		if (SECRET_KEYS.includes(key) && typeof value === "string" && value.startsWith("****")) {
			reenter.push(key);
			continue;
		}
		writable[key] = value;
	}
	const harnessHome = ctx.harnessHome ?? defaultHarnessHome();
	const plans = [];
	for (const [profile, traveled] of Object.entries(file.profiles)) {
		const local = await readProfileManifest(harnessHome, profile);
		plans.push({
			profile,
			plan: buildImportPlan(local, profile, traveled)
		});
	}
	const totalSteps = plans.reduce((sum, entry) => sum + entry.plan.steps.length, 0);
	if (!apply) {
		const settingRows = Object.keys(writable).map((key) => `- \`${key}\``);
		const planRows = plans.flatMap(({ profile, plan }) => plan.steps.map((step) => step.kind === "add" ? `- 安装 \`${profile}\` ← ${step.spec}` : `- 启用 bundle \`${profile}\` ← ${step.bundle}`));
		return {
			reply: [
				`**导入预览**（${origin} · ${file.exportedAt}）：`,
				`- 将写入共享设置：${settingRows.length === 0 ? "（无）" : ""}`,
				...settingRows,
				...planRows,
				...reenter.length > 0 ? [`- ⚠️ 凭证已掩码，导入后需重设：${reenter.map((key) => `\`${key}\``).join("、")}`] : [],
				...totalSteps === 0 && settingRows.length === 0 ? ["- 本机已是目标状态，无需变更"] : [],
				...warning !== null ? ["", warning] : [],
				"",
				`确认执行请发：\`/bot import apply${nameArg !== void 0 && nameArg !== "" ? ` ${nameArg}` : ""}\``
			].join("\n"),
			resolved: true
		};
	}
	if (Object.keys(writable).length > 0) await updateSettings(ctx.home, (current) => ({
		...current,
		...writable
	}));
	const runner = ctx.runCommand ?? defaultRunner;
	const lines = [`**导入执行完毕**（${origin}）：`];
	lines.push(`- ✅ 共享设置写入 ${Object.keys(writable).length} 个键`);
	for (const { profile, plan } of plans) {
		if (plan.steps.length === 0) {
			lines.push(`- ✅ profile \`${profile}\`：插件清单已一致`);
			continue;
		}
		const result = await applySyncPlan(plan, runner);
		lines.push(`- profile \`${profile}\`：成功 ${result.ran.length}，跳过 ${result.skipped.length}，失败 ${result.failures.length}`);
		for (const step of result.ran) lines.push(`  - ✅ ${step.spec}`);
		for (const step of result.skipped) lines.push(`  - ⏸ \`${step.bundle}\`（已装未启用，请人工确认）`);
		for (const failure of result.failures) lines.push(`  - ⚠️ ${failure.step.spec}：${failure.error}`);
	}
	if (reenter.length > 0) lines.push(`- ⚠️ 请补录凭证：${reenter.map((key) => `\`/bot set ${key} <值>\``).join("、")}`);
	if (warning !== null) lines.push("", warning);
	return {
		reply: lines.join("\n"),
		resolved: true
	};
}
/**
* Renew this machine's presence line in the cloud arbitration file — the
* "login heartbeat" of the three-state model. Read-merge-write on a single
* cloud slot: concurrent writers may clobber each other's lastSeen, which
* only blurs presence precision (minutes) and never corrupts the active
* slot. Failures are swallowed; presence is advisory.
*/
async function renewPresence(ctx) {
	const cloud = cloudOf(ctx);
	if (cloud === null) return;
	try {
		const identity = await ensureDeviceId(ctx.home);
		const previous = await readCloudArbitration(ctx);
		const key = endpointKey(identity.deviceId, ctx.form, ctx.profile);
		const entry = {
			name: identity.deviceName,
			form: ctx.form,
			profile: ctx.profile,
			version: ctx.bridgeVersion,
			lastSeen: Date.now()
		};
		const base = previous ?? {
			activeDeviceId: identity.deviceId,
			activeName: identity.deviceName,
			form: ctx.form,
			profile: ctx.profile,
			activeEndpoint: key,
			updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
			devices: {}
		};
		await cloud.putJson(CLOUD_ARBITRATION_NAME, JSON.stringify({
			...base,
			devices: {
				...base.devices,
				[key]: entry
			}
		}, null, 2));
	} catch {}
}
/**
* Election: when the arbitration's active ENDPOINT has gone silent past the
* presence timeout, the online endpoint with the lexicographically smallest
* endpoint key claims the slot — deterministic, so concurrent electors
* converge on one winner even without an atomic test-and-set on the drive.
* Keys are endpoint-scoped (device+form+profile): on one machine the web and
* desktop forms are separate contenders, so a silent web form hands the slot
* to desktop (or another machine) instead of deadlocking on a shared id.
* `known` is the caller's (possibly cached) arbitration; a fresh read happens
* only when an election looks possible, keeping the quiet path API-free.
*/
async function claimIfActiveStale(ctx, known) {
	if (known === null) return false;
	const mine = endpointKey((await ensureDeviceId(ctx.home)).deviceId, ctx.form, ctx.profile);
	if (arbitrationActiveKey(known) === mine) return false;
	const knownKey = arbitrationActiveKey(known);
	const activeSeen = known.devices?.[knownKey]?.lastSeen ?? Date.parse(known.updatedAt);
	if (Number.isNaN(activeSeen) || Date.now() - activeSeen < 18e4) return false;
	if (cloudOf(ctx) === null) return false;
	const latest = await readCloudArbitration(ctx);
	if (latest === null) return false;
	const latestKey = arbitrationActiveKey(latest);
	if (latestKey === mine) return false;
	const latestSeen = latest.devices?.[latestKey]?.lastSeen ?? Date.parse(latest.updatedAt);
	if (!Number.isNaN(latestSeen) && Date.now() - latestSeen < 18e4) return false;
	if (Object.entries(latest.devices ?? {}).filter(([key, entry]) => key !== latestKey && Date.now() - entry.lastSeen < 18e4).map(([key]) => key).some((key) => key < mine)) return false;
	await publishArbitration(ctx);
	return true;
}
/** `/bot name [readable-name]` — show or set this machine's roster name. */
async function nameReply(ctx, rest) {
	const name = rest.join(" ").trim();
	if (name === "") {
		const identity = await ensureDeviceId(ctx.home);
		return {
			reply: `当前设备名：**${identity.deviceName}**（\`${identity.deviceId}\`）。改名：\`/bot name <新名字>\``,
			resolved: true
		};
	}
	const next = await patchDeviceState({ deviceName: name }, ctx.home);
	return {
		reply: `✅ 设备名已改为 **${next.deviceName}**（\`${next.deviceId}\`）。`,
		resolved: true
	};
}
/**
* `/bot account` — named Feishu-app credential sets for one-command account
* switching. A "switch" rewrites the transport keys in the shared settings
* (exactly what two `/bot set` calls would do, but atomically and without
* pasting a secret into chat twice), so the normal restart/reconnect path
* picks the new identity up. Secrets never echo unmasked.
*/
async function accountReply(ctx, rest) {
	const [action, name, ...noteParts] = rest;
	const book = await readAccounts(ctx.home);
	if (action === void 0) {
		const names = Object.keys(book.accounts);
		if (names.length === 0) return {
			reply: "**账号库**为空。存当前凭证：`/bot account save <名字> [备注]`；切换：`/bot account use <名字>`。",
			resolved: true
		};
		return {
			reply: "",
			resolved: true,
			card: buildAccountCard({
				entries: names.map((key) => ({
					name: key,
					maskedAppId: maskSecret(book.accounts[key].appId),
					savedAt: book.accounts[key].savedAt,
					active: book.active === key
				})),
				hint: "「使用」切换到该账号（写入共享设置，重启后生效）；「忘记」从账号库删除。"
			})
		};
	}
	if (action === "save") {
		if (name === void 0 || name === "") return {
			reply: "⚠️ 格式：`/bot account save <名字> [备注]`",
			resolved: false
		};
		if (ctx.credentials === void 0) return {
			reply: "⚠️ 本端当前没有可保存的凭证（尚未 onboard）。",
			resolved: false
		};
		const { appId, appSecret, domain } = ctx.credentials;
		book.accounts[name] = {
			appId,
			appSecret,
			...domain !== void 0 ? { domain } : {},
			savedAt: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
			...noteParts.length > 0 ? { note: noteParts.join(" ") } : {}
		};
		await writeAccounts(book, ctx.home);
		return {
			reply: `✅ 当前凭证已存为 **${name}**（\`${maskSecret(appId)}\`）。查看：\`/bot account\`。`,
			resolved: true
		};
	}
	if (action === "use") {
		if (name === void 0 || name === "") return {
			reply: "⚠️ 格式：`/bot account use <名字>`",
			resolved: false
		};
		const outcome = await accountUseByName(ctx, name);
		return {
			reply: outcome.text,
			resolved: outcome.ok
		};
	}
	if (action === "forget") {
		if (name === void 0 || name === "") return {
			reply: "⚠️ 格式：`/bot account forget <名字>`",
			resolved: false
		};
		const outcome = await accountForgetByName(ctx, name);
		return {
			reply: outcome.text,
			resolved: outcome.ok
		};
	}
	return {
		reply: "⚠️ 未知动作。可用：`/bot account`（列表）/ `save <名字>` / `use <名字>` / `forget <名字>`",
		resolved: false
	};
}
/**
* Switch the shared transport keys to a saved account — the guts of
* `/bot account use`, exported for the account card's 使用 button.
* `ok:false` marks a refusal (unknown name) so the command path can flag it
* unresolved; the text is the human-facing line either way.
*/
async function accountUseByName(ctx, name) {
	const book = await readAccounts(ctx.home);
	const account = book.accounts[name];
	if (account === void 0) return {
		text: `⚠️ 账号库里没有 **${name}**。已有：${Object.keys(book.accounts).map((key) => `\`${key}\``).join(" / ") || "（空）"}`,
		ok: false
	};
	await updateSettings(ctx.home, (current) => ({
		...current,
		appId: account.appId,
		appSecret: account.appSecret,
		...account.domain !== void 0 ? { domain: account.domain } : {}
	}));
	book.active = name;
	await writeAccounts(book, ctx.home);
	return {
		text: [
			`✅ 已切换到账号 **${name}**（\`${maskSecret(account.appId)}\`）——凭证写入共享设置。`,
			"⚠️ 传输层身份已变更：本端发 `/restart` 生效（desktop 端重启 DSH Desktop 生效）；其它端下次启动自动采用。",
			"提醒：同一飞书 app 双端同连会双投递，切换后确认旧端已停或退避。"
		].join("\n"),
		ok: true
	};
}
/** Remove one saved account and clear an active marker — the card's 忘记 button. */
async function accountForgetByName(ctx, name) {
	const book = await readAccounts(ctx.home);
	if (book.accounts[name] === void 0) return {
		text: `⚠️ 账号库里没有 **${name}**。`,
		ok: false
	};
	delete book.accounts[name];
	if (book.active === name) delete book.active;
	await writeAccounts(book, ctx.home);
	return {
		text: `✅ 账号 **${name}** 已从账号库删除。`,
		ok: true
	};
}
/**
* `/bot devices` — the device roster: this machine (with its lifecycle state),
* whoever the heartbeat currently sees, and any machine a migration file came
* from. The roster is informational; the Feishu app itself stays single-active.
*/
async function devicesReply(ctx) {
	const identity = await ensureDeviceId(ctx.home);
	const state = await readDeviceState(ctx.home);
	const peers = await listPeers(ctx.home);
	const lines = [`**设备台账**（飞书 app 单活跃——同一时刻只有一端回复消息）：`];
	lines.push(`- **本机** \`${identity.deviceName}\`（\`${identity.deviceId}\`）：profile \`${ctx.profile}\`（${ctx.form}）v${ctx.bridgeVersion}${state.retired ? " —— **已退位**，发 `/bot activate` 重新启用" : " —— ✅ 活跃"}`);
	if (peers.length === 0) lines.push("- 在线对端：无");
	else for (const peer of peers) lines.push(`- 在线：\`${peer.host}\` profile \`${peer.profile}\`（${peer.form}）v${peer.bridgeVersion}`);
	const arbitration = await readCloudArbitration(ctx);
	if (arbitration !== null) {
		const mine = isActiveEndpoint(arbitration, identity.deviceId, ctx.form, ctx.profile);
		const activeForm = arbitration.form ?? "?";
		const activeProfile = arbitration.profile ?? "?";
		lines.push(`- 云端仲裁活跃：**${arbitration.activeName}**（${activeForm}/${activeProfile}）${mine ? " = 本端" : ""} · 更新于 ${arbitration.updatedAt}`);
		const activeKey = arbitrationActiveKey(arbitration);
		for (const [key, entry] of Object.entries(arbitration.devices ?? {})) {
			const age = Date.now() - entry.lastSeen;
			const online = age < PRESENCE_TIMEOUT_MS;
			const activeTag = key === activeKey ? " · 🎖 活跃" : "";
			const where = `${entry.form}/${entry.profile ?? "?"}`;
			lines.push(`  - \`${entry.name}\`（${where}）v${entry.version} —— ${online ? `在线（${Math.round(age / 1e3)}s 前）` : `离线（${Math.round(age / 6e4)}min 前）`}${activeTag}`);
		}
	}
	try {
		const file = await readMigration(void 0, ctx.home);
		lines.push(`- 迁移档案：来自 \`${file.from.host}\`（${file.exportedAt}）`);
	} catch {}
	lines.push("", "转移动作：本机 `/bot export include-secrets --to-feishu` → 新机 `/bot import --from-feishu apply` → 本机 `/bot retire`。改设备名：`/bot name <名字>`。");
	return {
		reply: lines.join("\n"),
		resolved: true
	};
}
/**
* `/bot retire` — take THIS machine out of the reply path (e.g. after
* exporting to a successor). The flag is per-machine local state; inbound
* messages get a one-line notice instead of an agent turn until
* `/bot activate` clears it.
*/
async function retireReply(ctx) {
	if ((await readDeviceState(ctx.home)).retired) return {
		reply: "本机已是退位状态。重新启用：`/bot activate`。",
		resolved: true
	};
	await patchDeviceState({
		retired: true,
		retiredAt: (/* @__PURE__ */ new Date()).toISOString(),
		note: `retired on ${os.hostname()}`
	}, ctx.home);
	return {
		reply: [
			`✅ 本机 \`${os.hostname()}\` 已退位——后续消息不再驱动 agent，只回本提示。`,
			"重新启用：`/bot activate`。",
			"提醒：若迁移到新机，确认新机 `/bot import apply` 完成后再退位，避免飞书端无人应答。"
		].join("\n"),
		resolved: true
	};
}
/** `/bot activate` — clear this machine's retired flag, and when the cloud
* carrier is available, claim the active slot so other machines stand down.
* Claiming happens even when the machine was never retired: activation IS
* the takeover gesture for a fresh machine joining the fleet. */
async function activateReply(ctx) {
	const wasRetired = (await readDeviceState(ctx.home)).retired === true;
	if (wasRetired) await patchDeviceState({
		retired: false,
		activatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}, ctx.home);
	const cloudLine = await publishArbitration(ctx);
	return {
		reply: `${wasRetired ? `✅ 本机 \`${os.hostname()}\` 已重新激活，恢复正常应答。` : `✅ 本机 \`${os.hostname()}\` 已认领活跃槽位，后续消息由本机应答。`}${cloudLine}`,
		resolved: true
	};
}
function isSharedKey(key) {
	return SHARED_KEYS.includes(key);
}
function syncDirHint() {
	return "`~/.dsh/dsh-lark-bridge/settings.json`";
}
function defaultHarnessHome() {
	return process.env.DSH_HOME ?? path.join(os.homedir(), ".dsh");
}
/** Production runner: upstream CLI, 2-minute ceiling per package. */
const defaultRunner = (command) => new Promise((resolve, reject) => {
	exec(command, { timeout: 12e4 }, (error) => {
		if (error !== null) reject(error);
		else resolve();
	});
});
//#endregion
//#region lib/types/host.js
/**
* Narrow local contracts for the DSH host services and events this plugin
* consumes. Keeping these structural copies (instead of importing host source
* packages) lets the package build self-contained; a composed DSH profile
* supplies the real implementations at runtime. Field shapes mirror
* `@deepseek-ai/dsh-agent`, `@deepseek-ai/dsh-session`, and
* `@deepseek-ai/dsh-user-approval` as of dsh main 2026-08-20 (was 0.0.1-rc.2).
* P1 alignment: cancel signature, GoalChange clear-tombstone, and Cordis event
* guards expanded for perfect-plugin roadmap.
* @module dsh-lark-bridge/host
*/
/**
* Narrow a session event to the assembled assistant message for one step.
* @param event - any session event.
* @returns whether `event.data` carries {@link AssistantMessageData}.
*/
function isAssistantMessageEvent(event) {
	return event.type === "assistant/message";
}
/**
* Narrow a session event to a closed turn boundary.
* @param event - any session event.
* @returns whether `event.data` carries {@link TurnEndData}.
*/
function isTurnEndEvent(event) {
	return event.type === "turn/end";
}
/**
* Narrow a session event to the opening of one step.
* @param event - any session event.
* @returns whether `event.data` carries {@link StepStartData}.
*/
function isStepStartEvent(event) {
	return event.type === "step/start";
}
/**
* Narrow a session event to one todo-list replacement.
* @param event - any session event.
* @returns whether `event.data` carries {@link TodoWriteData}.
*/
function isTodoWriteEvent(event) {
	return event.type === "todo/write";
}
/**
* Narrow a session event to one goal snapshot mutation.
* @param event - any session event.
* @returns whether `event.data` carries {@link GoalChangeData}.
*/
function isGoalChangeEvent(event) {
	return event.type === "goal/change";
}
/** Narrow a session event to one workflow run opening. */
function isWorkflowRunStartEvent(event) {
	return event.type === "tool-workflow/run-start";
}
/** Narrow a session event to one workflow member publication. */
function isWorkflowAgentStartEvent(event) {
	return event.type === "tool-workflow/agent-start";
}
/** Narrow a session event to one workflow member settlement. */
function isWorkflowAgentEndEvent(event) {
	return event.type === "tool-workflow/agent-end";
}
/** Narrow a session event to one workflow run closing. */
function isWorkflowRunEndEvent(event) {
	return event.type === "tool-workflow/run-end";
}
/** Narrow a session event to a compaction lock opening. */
function isCompactionStartEvent(event) {
	return event.type === "compaction/start";
}
/** Narrow a session event to a compaction lock releasing. */
function isCompactionEndEvent(event) {
	return event.type === "compaction/end";
}
/** Narrow a session event to a compaction summary (what replaced old history). */
function isCompactionSummaryEvent(event) {
	return event.type === "compaction/summary";
}
/** Narrow a session event to a model-free prune of old history. */
function isCompactionPruneEvent(event) {
	return event.type === "compaction/prune";
}
/**
* Whether the event declares files the model wants delivered.
*
* The guard checks the shape, not just the name: a host that emits the
* event with a different payload should leave the bridge's delivery path
* closed rather than deliver something it cannot read.
*/
function isPresentedEvent(event) {
	if (event.type !== "deliverables/presented") return false;
	const data = event.data;
	if (typeof data !== "object" || data === null) return false;
	const candidate = data;
	if (typeof candidate.turn !== "number" || typeof candidate.callId !== "string") return false;
	if (!Array.isArray(candidate.files)) return false;
	return candidate.files.every((file) => {
		if (typeof file !== "object" || file === null) return false;
		const entry = file;
		if (typeof entry.path !== "string" || entry.path === "") return false;
		return entry.description === void 0 || typeof entry.description === "string";
	});
}
function isSubagentDescriptorEvent(event) {
	return event.type === "subagent/descriptor";
}
function isSubagentCatalogEvent(event) {
	return event.type === "subagent/catalog";
}
/** Narrow a session event to one schedule mutation. */
function isScheduleChangeEvent(event) {
	return event.type === "schedule/change";
}
/** Narrow a session event to one DeepSeek search request. */
function isWebSearchRequestEvent(event) {
	return event.type === "web/deepseek-search-llm-request";
}
/** Narrow a session event to one scheduled model-call retry. */
function isLlmRetryEvent(event) {
	return event.type === "llm/retry";
}
/**
* Narrow a session event to one raw assistant stream chunk.
* @param event - any session event.
* @returns whether `event.data` carries {@link AssistantChunkData}.
*/
/**
* Narrow a Cordis event to agent lifecycle status.
*/
function isAssistantChunkEvent(event) {
	return event.type === "assistant/chunk";
}
/**
* Narrow a session event to one completed tool call's result.
* @param event - any session event.
* @returns whether `event.data` carries {@link ToolResultData}.
*/
function isToolResultEvent(event) {
	return event.type === "tool/result";
}
/**
* The call one result answers, and the text it produced.
* @param data - the completed result payload.
* @returns the call id and its joined text output.
*/
function toolResultText(data) {
	const block = data.message.content[0];
	const flat = block?.text ?? "";
	const nested = (block?.content ?? []).filter((inner) => inner.type === "text" && inner.text !== void 0).map((inner) => inner.text).join("");
	return {
		callId: block?.toolCallId ?? data.message.source?.callId,
		text: flat !== "" ? flat : nested
	};
}
/**
* Narrow a session event to one model-requested tool invocation.
* @param event - any session event.
* @returns whether `event.data` carries {@link ToolCallData}.
*/
function isToolCallEvent(event) {
	return event.type === "tool/call";
}
/**
* Join the text blocks of a committed assistant message.
* @param data - the committed message payload.
* @returns the concatenated text, empty when the step produced none.
*/
function assistantText(data) {
	return data.message.content.filter((block) => block.type === "text" && block.text !== void 0 && block.text !== "").map((block) => block.text).join("");
}
/**
* Render a failed turn's reason as one operator-readable line.
* @param data - the closed turn payload.
* @returns the error detail, empty when the turn did not fail.
*/
function turnErrorDetail(data) {
	if (data.reason.kind !== "error") return "";
	const error = data.reason.error;
	return error === void 0 ? "" : `${error.code ?? "error"}: ${error.message ?? ""}`.trimEnd();
}
/**
* Whether an event carries a team member.
*
* The version is checked, not just the name: a payload that does not carry
* version 2 is another shape, and rendering it as a member would show fields
* that are not there.
* @param event - the session event.
* @returns true when the event is a `team/member` event.
*/
function isTeamMemberEvent(event) {
	const data = event.data;
	return event.type === "team/member" && data !== void 0 && data !== null && data.version === 2 && typeof data.teamId === "string" && data.member !== void 0 && data.member !== null && typeof data.member.id === "string" && typeof data.member.name === "string";
}
/**
* Whether an event carries a shared team task.
* @param event - the session event.
* @returns true when the event is a `team/task` event.
*/
function isTeamTaskEvent(event) {
	const data = event.data;
	return event.type === "team/task" && data !== void 0 && data !== null && data.version === 2 && typeof data.teamId === "string" && data.task !== void 0 && data.task !== null && typeof data.task.id === "string" && typeof data.task.subject === "string";
}
/**
* Whether an event carries a queued mailbox message.
* @param event - the session event.
* @returns true when the event is a `team/message/queued` event.
*/
function isTeamMessageEvent(event) {
	const data = event.data;
	return event.type === "team/message/queued" && data !== void 0 && data !== null && data.version === 2 && typeof data.teamId === "string" && data.message !== void 0 && data.message !== null && typeof data.message.id === "string";
}
/**
* Whether an event acknowledges a queued mailbox message.
* @param event - the session event.
* @returns true when the event is a `team/message/delivered` event.
*/
function isTeamMessageDeliveredEvent(event) {
	const data = event.data;
	return event.type === "team/message/delivered" && data !== void 0 && data !== null && data.version === 2 && typeof data.teamId === "string" && typeof data.messageId === "string" && typeof data.targetId === "string";
}
/**
* Narrow a session event to a message the human at the chat typed.
*
* Only the human's own words qualify. The same event carries instruction,
* context, goal and reminder messages the host writes itself — all of them
* `source.kind` values other than `user` — and none of them are something a
* reader of the thinking process would recognise as their own sentence.
*
* @param event - any session event.
* @returns whether the event is a message the human sent.
*/
function isUserChatMessageEvent(event) {
	if (event.type !== "user/message") return false;
	const raw = event.data;
	if (raw === void 0 || raw === null) return false;
	const message = raw.message ?? raw;
	if (typeof message.id !== "string") return false;
	if (!Array.isArray(message.content)) return false;
	return message.source?.kind === "user";
}
/**
* 这条事件是不是 `dsh-schedule` 为开启一轮而注入的提醒。
*
* 定时投递就是一条普通 `user/message`，只是 source 写着 `schedule`——宿主在
* `@deepseek-ai/dsh-schedule` 里正是这么标的。这个区别在重启之后才要紧：没人发过
* 消息的会话，桥没有它的 chat binding，而 schedule 驱动的一轮恰好是「重建绑定既安全
* （id 本身就带着 chat）又必要（没有别的东西会渲染这个答案）」的唯一情形。
*
* @param event - 任意会话事件。
* @returns 是否是 schedule 自己的提醒。
*/
function isScheduleDrivenMessage(event) {
	if (event.type !== "user/message") return false;
	const raw = event.data;
	if (raw === void 0 || raw === null) return false;
	return (raw.source ?? raw.message?.source)?.kind === "schedule";
}
/**
* Narrow a session event to a message relayed from a teammate.
*
* @param event - any session event.
* @returns whether the event is a `user/message` a teammate sent.
*/
function isTeamRelayMessageEvent(event) {
	if (event.type !== "user/message") return false;
	const data = event.data;
	if (data === void 0 || data === null) return false;
	const message = data.message;
	if (message === void 0 || message === null) return false;
	if (typeof message.id !== "string") return false;
	if (!Array.isArray(message.content)) return false;
	const source = message.source;
	if (source === void 0 || source === null) return false;
	return source.kind === "agent-message";
}
//#endregion
//#region lib/types/outbound.js
/**
* Outbound rendering: how one owned chat's session events become chat output.
* Two renderers share the {@link OutboundRenderer} surface — a plain-message
* renderer that sends one markdown message per completed step, and a streaming
* renderer that keeps one typewriter card per turn.
* @module dsh-lark-bridge/outbound
*/
/**
* Off-protocol tool-call markup a model may emit as plain text instead of
* using the structured tool-call API — DeepSeek's native `DSML` form, whose
* delimiters use fullwidth vertical bars. Model text is an untrusted boundary,
* so this presentation guard removes the whole block; an unterminated opener
* (a truncated stream) cuts to the end of the text.
*/
const TOOL_CALL_MARKUP = /<｜｜DSML｜｜tool_calls>[\s\S]*?(?:<\/｜｜DSML｜｜tool_calls>|$)/g;
/** Appended once when {@link stripToolCallMarkup} removed a block, so a swallowed attempt is not read as a finished thought. */
const MARKUP_NOTICE = "\n\n⚠️ 模型输出了未被识别的工具调用标记，已省略——通常意味着本次请求没有可用工具。";
/**
* Remove off-protocol tool-call markup from model text.
* @param text - committed assistant text, exactly as the model produced it.
* @returns the text without markup blocks, plus one notice when any was removed.
*/
/** Render a unified-diff block when a tool call edits a file.
*  Recognises str_replace_editor's old_str/new_str pattern. */
function tryRenderDiff(name, argsJson) {
	if (!name.includes("str_replace") && !name.includes("edit")) return void 0;
	try {
		const args = JSON.parse(argsJson);
		const oldStr = args.old_str ?? args.old_string;
		const newStr = args.new_str ?? args.new_string;
		if (typeof oldStr !== "string" || typeof newStr !== "string") return void 0;
		const del = oldStr.split("\n").map((l) => `- ${l}`);
		const add = newStr.split("\n").map((l) => `+ ${l}`);
		return [
			"```diff",
			...del,
			...add,
			"```"
		].join("\n");
	} catch {
		return;
	}
}
function stripToolCallMarkup(text) {
	if (!TOOL_CALL_MARKUP.test(text)) return text;
	TOOL_CALL_MARKUP.lastIndex = 0;
	return `${text.replace(TOOL_CALL_MARKUP, "").trimEnd()}${MARKUP_NOTICE}`;
}
/**
* Render one tool invocation as an activity line.
* @param label - what this call does, from {@link DescribeCall}.
* @returns the markdown line inserted into a streaming card.
*/
function activityLine(label) {
	return `\n\n🔧 ${label}\n`;
}
/** Final content for a card whose turn ended without producing anything. */
const IDLE_TURN_NOTE = "（本轮没有产生输出）";
/**
* Guidance appended when a failure will repeat on every later turn.
*
* A route that rejects image content rejects the whole request, and by then the
* image is in the session log — which every later request resends, compaction
* included. So the turn does not just fail: the conversation does, and saying
* only the error code leaves someone retrying it forever.
*/
const POISONED_HISTORY_HINT = "\n\n此会话历史中已包含模型无法处理的内容，之后每轮都会以同样原因失败。需要换一个会话才能继续。";
/**
* Render a failed turn as one chat line.
* @param detail - the rendered failure detail, possibly empty.
* @returns the operator-facing failure line.
*/
function failureLine(detail) {
	const line = `⚠️ 本轮任务失败 ${detail}`.trimEnd();
	return detail.startsWith("UNSUPPORTED_CONTENT") ? `${line}${POISONED_HISTORY_HINT}` : line;
}
/**
* Derive the send options one reply target implies. A target inside a topic
* thread also needs `replyInThread`, or the reply leaves the thread and lands
* in the chat's main channel.
* @param target - the aimed reply target, or undefined for plain chat sends.
* @returns the options every outbound call of that reply carries, or undefined to send with none.
*/
function replyOptions(target) {
	if (target === void 0) return void 0;
	return {
		replyTo: target.messageId,
		...target.threadId === void 0 ? {} : { replyInThread: true }
	};
}
/**
* Renderer that sends one plain markdown message per completed step. Needs no
* card permissions; tool activity stays off the chat because each line would
* cost its own message.
* @param port - outbound transport.
* @param chatId - the owned chat.
* @param onFailure - report an outbound failure.
* @returns the renderer.
*/
function createMessageRenderer(port, chatId, onFailure) {
	/** Options carried by every send while a reply target is aimed. */
	let aimed;
	const send = (input) => {
		port.send(chatId, input, aimed).catch(onFailure);
	};
	return {
		handle(event) {
			if (isAssistantMessageEvent(event)) {
				const text = stripToolCallMarkup(assistantText(event.data));
				if (text !== "") send({ markdown: text });
				return;
			}
			if (isTurnEndEvent(event) && event.data.reason.kind === "error") send({ text: failureLine(turnErrorDetail(event.data)) });
		},
		close: () => Promise.resolve(),
		aim(target) {
			aimed = replyOptions(target);
		}
	};
}
/**
* Open one streaming card. Ops queue while the SDK producer drains them, so
* event handlers never block. When the transport rejects the stream — a
* deployment without card permissions, for example — the accumulated text is
* sent once as a plain markdown message instead, so the answer still arrives.
* @param port - outbound transport.
* @param chatId - the owned chat.
* @param opts - reply options fixed when the card opens; the fallback reuses
* them, so a card and the message standing in for it land in the same place.
* @param onFailure - report the stream failure that triggered the fallback.
* @returns the handle its owner drives and settles.
*/
function openStream(port, chatId, opts, onFailure) {
	const ops = [];
	/** Everything the card should hold, for the plain-message fallback. */
	let full = "";
	let done = false;
	let wake;
	const release = () => {
		const resume = wake;
		wake = void 0;
		resume?.();
	};
	const settled = port.stream(chatId, { markdown: async (controller) => {
		for (;;) {
			const op = ops.shift();
			if (op === void 0) {
				if (done) return;
				await new Promise((resolve) => {
					wake = resolve;
				});
				continue;
			}
			if (op.kind === "append") await controller.append(op.text);
			else await controller.setContent(op.text);
		}
	} }, opts).then(() => true, (error) => {
		onFailure(error);
		return false;
	});
	return {
		append(text) {
			full += text;
			ops.push({
				kind: "append",
				text
			});
			release();
		},
		set(text) {
			full = text;
			ops.push({
				kind: "set",
				text
			});
			release();
		},
		async finish() {
			done = true;
			release();
			if (await settled) return;
			if (full === "") return;
			await port.send(chatId, { markdown: full }, opts).catch(onFailure);
		}
	};
}
/**
* Renderer that keeps one streaming typewriter card per turn.
*
* The card is created at the step boundary, because opening it costs two
* sequential transport round trips and a fast model would otherwise finish its
* answer inside that window — every delta would arrive buffered and the whole
* reply would land at once. Text then streams as it is produced, tool activity
* appears inline, reasoning streams until the answer replaces it, and each
* committed step corrects the card when the model's raw text carried markup the
* chat must not show.
* @param port - outbound transport.
* @param chatId - the owned chat.
* @param options - presentation choices and failure reporting.
* @returns the renderer.
*/
function createStreamRenderer(port, chatId, options) {
	const { showProcess, presentCall, onFailure } = options;
	let live;
	/** Options carried by every card opened, and every send made, while a reply target is aimed. */
	let aimed;
	/** Settlements of turns already closed, awaited by {@link OutboundRenderer.close}. */
	const closing = /* @__PURE__ */ new Set();
	const track = (settling) => {
		closing.add(settling);
		settling.finally(() => closing.delete(settling));
	};
	/** The card's authoritative content: everything committed, plus this step's text. */
	const render = (turn) => turn.segments.join("") + turn.liveText;
	/**
	* Drop the reasoning currently on the card, which is what makes the answer
	* replace the thinking rather than follow it.
	* @param turn - the live turn whose reasoning is pending.
	* @returns whether the card now diverges from {@link render} and must be rewritten.
	*/
	const settleReasoning = (turn) => {
		if (turn.pendingReasoning === "") return false;
		turn.pendingReasoning = "";
		return true;
	};
	/** The card for `turn`, opened lazily so a turn with no content sends nothing. */
	const ensure = (turn) => {
		if (live !== void 0 && live.turn === turn) return live;
		if (live !== void 0) track(live.handle.finish());
		live = {
			turn,
			handle: openStream(port, chatId, aimed, onFailure),
			segments: [],
			liveText: "",
			pendingReasoning: "",
			dirty: false,
			produced: false
		};
		return live;
	};
	return {
		handle(event) {
			if (isStepStartEvent(event)) {
				ensure(event.data.turn);
				return;
			}
			if (isAssistantChunkEvent(event)) {
				const { chunk } = event.data;
				if (chunk.text === void 0 || chunk.text === "") return;
				if (chunk.type === "reasoning-delta") {
					if (!showProcess) return;
					const turn = ensure(event.data.turn);
					turn.pendingReasoning += chunk.text;
					turn.handle.append(chunk.text);
					return;
				}
				if (chunk.type !== "text-delta") return;
				const turn = ensure(event.data.turn);
				turn.produced = true;
				turn.liveText += chunk.text;
				if (settleReasoning(turn)) turn.handle.set(render(turn));
				else turn.handle.append(chunk.text);
				return;
			}
			if (isAssistantMessageEvent(event)) {
				const raw = assistantText(event.data);
				const clean = stripToolCallMarkup(raw);
				const turn = ensure(event.data.turn);
				turn.produced = true;
				if (settleReasoning(turn)) turn.dirty = true;
				turn.segments.push(clean);
				turn.liveText = "";
				if (clean !== raw) turn.dirty = true;
				return;
			}
			if (isToolCallEvent(event)) {
				if (!showProcess) return;
				const turn = ensure(event.data.turn);
				turn.produced = true;
				const diffBlock = tryRenderDiff(event.data.name, event.data.arguments);
				if (diffBlock !== void 0) {
					turn.segments.push(diffBlock);
					turn.dirty = true;
				}
				const line = activityLine(presentCall(event.data.name, event.data.arguments).title);
				const rewrite = settleReasoning(turn);
				turn.segments.push(line);
				if (rewrite) turn.handle.set(render(turn));
				else turn.handle.append(line);
				return;
			}
			if (isTurnEndEvent(event)) {
				const failure = event.data.reason.kind === "error" ? failureLine(turnErrorDetail(event.data)) : "";
				if (live === void 0 || live.turn !== event.data.turn) {
					if (failure !== "") port.send(chatId, { text: failure }, aimed).catch(onFailure);
					return;
				}
				const turn = live;
				live = void 0;
				if (settleReasoning(turn)) turn.dirty = true;
				if (failure !== "") {
					turn.segments.push(`\n\n${failure}`);
					turn.dirty = true;
				}
				if (!turn.produced && failure === "" && turn.segments.length === 0) {
					turn.segments.push(IDLE_TURN_NOTE);
					turn.dirty = true;
				}
				if (turn.dirty) turn.handle.set(render(turn));
				track(turn.handle.finish());
			}
		},
		async close() {
			const pending = [...closing];
			if (live !== void 0) {
				const turn = live;
				live = void 0;
				pending.push(turn.handle.finish());
			}
			await Promise.allSettled(pending);
		},
		aim(target) {
			aimed = replyOptions(target);
		}
	};
}
//#endregion
//#region lib/types/clock.js
/**
* Wall-clock rendering shared by everything that shows a time.
*
* Two very different readers need the same instant rendered the same way: the
* human reading a card or a thinking process, and the model reading its own
* input. Keeping one formatter keeps "22:31:07" from meaning two things in one
* conversation — and keeps the two call sites from drifting apart the way
* copies do.
*
* This module deliberately depends on nothing in the plugin: `cot.ts` and
* `bridge.ts` both use it, and `bridge.ts` already imports `cot.ts`, so a
* formatter living in either would close an import cycle.
* @module dsh-lark-bridge/clock
*/
/**
* Split one epoch instant into local date, local time and UTC offset.
* @param at - epoch milliseconds.
* @returns the parts, in the machine's own time zone.
*/
function partsOf(at) {
	const date = new Date(at);
	const parts = {};
	for (const { type, value } of new Intl.DateTimeFormat("en-CA", {
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hour12: false
	}).formatToParts(date)) parts[type] = value;
	const offsetMinutes = -date.getTimezoneOffset();
	const sign = offsetMinutes >= 0 ? "+" : "-";
	const abs = Math.abs(offsetMinutes);
	const offset = `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
	const second = parts.second === "60" ? "59" : parts.second;
	return {
		date: `${parts.year}-${parts.month}-${parts.day}`,
		time: `${parts.hour}:${parts.minute}:${second}`,
		offset
	};
}
/**
* Render a short wall-clock stamp for something that has not happened yet:
* `09:57` later today, `11-06 20:41` on another day.
*
* A full `2026-11-06 20:41:23 (+08:00)` is what a log line needs and what a
* task list does not: the year, the seconds and the offset are identical for
* every row, so they bury the one part that differs. The date appears only
* when it is not today, which is the only case a bare clock time could be
* misread as "already passed".
* @param at - epoch milliseconds.
* @param now - the reference instant, defaulting to the current clock.
* @returns the stamp, or '' when there is nothing to render.
*/
function shortStamp(at, now = Date.now()) {
	if (at === void 0 || !Number.isFinite(at) || at <= 0) return "";
	const target = partsOf(at);
	const today = partsOf(now).date;
	if (target.date === today) return target.time.slice(0, 5);
	return `${target.date.slice(5)} ${target.time.slice(0, 5)}`;
}
/**
* Render how long until an instant, in the words a person would use: `还有 27
* 分钟`, `还有 3 小时 12 分钟`, `还有 2 天`.
*
* The mirror of {@link elapsedPhrase} for a schedule's next target. It stops at
* days on purpose: "还有 2 天" is the resolution a person needs to decide
* whether to wait, and a task list that says "还有 1 天 23 小时 58 分钟" is
* hiding that behind arithmetic.
* @param ms - the gap in milliseconds, already >= 0.
* @returns the phrase, or '' when it is not a usable number.
*/
function upcomingPhrase(ms) {
	if (ms === void 0 || !Number.isFinite(ms) || ms < 0) return "";
	if (ms < 6e4) return "不到 1 分钟";
	if (ms < 36e5) return `${Math.round(ms / 6e4)} 分钟`;
	if (ms < 864e5) {
		const hours = Math.floor(ms / 36e5);
		const minutes = Math.round(ms % 36e5 / 6e4);
		return minutes === 0 ? `${hours} 小时` : `${hours} 小时 ${minutes} 分钟`;
	}
	const days = Math.floor(ms / 864e5);
	const hours = Math.round(ms % 864e5 / 36e5);
	return hours === 0 ? `${days} 天` : `${days} 天 ${hours} 小时`;
}
/**
* Render one instant as the chat's local wall clock: `2026-11-01 01:42:33 (+08:00)`.
*
* 飞书给的 `createTime` 是毫秒时间戳，跟着服务器走；人说的是本地时间。一律
* 按本机时区转，并在行里带上偏移（`+08:00`），跨时区看日志时也不会误读。
*
* 精确到秒是有意为之：同一分钟里会有好几条消息（一次重启、一次追问），
* 只到分钟就分不出先后，而"先说了什么"往往正是要判断的东西。
* @param at - epoch milliseconds, or undefined when the transport supplied none.
* @returns the stamp, or undefined when there is nothing to render.
*/
function messageTimeStamp(at) {
	if (at === void 0 || !Number.isFinite(at) || at <= 0) return void 0;
	const { date, time, offset } = partsOf(at);
	return `${date} ${time} (${offset})`;
}
/**
* Render one instant as a bare clock time: `22:31:07`.
*
* What belongs in a thinking-process title. The date and the offset are the
* same for every line of one run, so repeating them on each tool call would
* be noise; the second is the whole point, because it is what lets a reader
* line a step up against the message that asked for it.
* @param at - epoch milliseconds.
* @returns the clock time, or undefined when there is nothing to render.
*/
function clockTime(at) {
	if (at === void 0 || !Number.isFinite(at) || at <= 0) return void 0;
	return partsOf(at).time;
}
/**
* Render a duration the way a reader scans it: `850ms`, `18.2s`, `4 分 12 秒`.
*
* A tool call that took eight milliseconds and one that took eight minutes mean
* very different things, and a single unit hides that: seconds would round the
* first to `0s`. Sub-second work therefore keeps its milliseconds, and long work
* keeps its minutes — the digit count is what makes the difference visible.
* @param ms - elapsed milliseconds.
* @returns the duration, or '' when it is not a usable number.
*/
function duration(ms) {
	if (ms === void 0 || !Number.isFinite(ms) || ms < 0) return "";
	if (ms < 1e3) return `${Math.round(ms)}ms`;
	if (ms < 6e4) return `${(ms / 1e3).toFixed(1)}s`;
	const seconds = Math.round(ms / 1e3);
	return `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
}
/**
* Render how long ago an instant was, in the words a person would use.
*
* The point of the number is not precision but scale: "8 小时前" and "3 分钟前"
* call for different behaviour from a model that is picking up a thread. So
* the form goes coarse as the gap grows — a day-old gap in hours says nothing
* a reader needs, and "几天前" says the one thing they do.
* @param ms - the gap in milliseconds, already >= 0.
* @returns the phrase, or '' when it is not a usable number.
*/
function elapsedPhrase(ms) {
	if (ms === void 0 || !Number.isFinite(ms) || ms < 0) return "";
	if (ms < 6e4) return "刚刚";
	if (ms < 36e5) return `${Math.round(ms / 6e4)} 分钟前`;
	if (ms < 864e5) {
		const hours = Math.floor(ms / 36e5);
		const minutes = Math.round(ms % 36e5 / 6e4);
		return minutes === 0 ? `${hours} 小时前` : `${hours} 小时 ${minutes} 分钟前`;
	}
	return `${Math.floor(ms / 864e5)} 天前`;
}
//#endregion
//#region lib/types/cot.js
/**
* The thinking process as a native CoT message.
*
* Feishu carries an agent's process as its own message, driven by AG-UI events,
* and renders it the way the platform's own agents look: reasoning streams into
* a thinking area, each tool call gets an icon and a title, each result gets a
* code block. That vocabulary lines up with the host's session events almost
* one to one, so this renderer translates rather than draws — and the final
* answer goes where the platform says it belongs, in an ordinary message.
* @module dsh-lark-bridge/cot
*/
/** How many events one write call may carry, per the API's own bound. */
const MAX_EVENTS_PER_WRITE = 50;
/** How long one event's JSON may be, per the API's own bound. */
const MAX_EVENT_CONTENT_CHARS = 4096;
/**
* Tool-call kinds the host reports, mapped to the platform's icon vocabulary.
* A kind with no counterpart falls through to the platform default rather than
* guessing at a shape the icon set does not carry.
*/
const TOOL_ICONS = {
	read: "read",
	edit: "write",
	delete: "write",
	move: "write",
	search: "search",
	fetch: "search",
	execute: "bash"
};
/** Tool names that spawn or drive subagents; their calls deserve a distinct label. */
const SUBAGENT_TOOLS = /* @__PURE__ */ new Set([
	"subagent",
	"subagent_report",
	"subagent_control",
	"send_message",
	"interrupt_agent",
	"list_agents"
]);
/** Prefix a subagent call's title so the chat reads it as a delegation, not a local tool. */
function subagentTitle(name, title) {
	return SUBAGENT_TOOLS.has(name) ? `🧑💻 ${title}` : title;
}
/**
* The last timestamp handed out, so the next one is strictly greater.
*
* The client ORDERS events by this value, and a run emits many within one
* millisecond — a burst of reasoning deltas sharing a timestamp is free to be
* reordered, which is how one sentence arrives interleaved with the next.
*/
let lastTimestamp = 0;
/**
* Encode one AG-UI event, bounding its payload and stamping it after every
* event already handed out.
* @param eventType - the AG-UI event name.
* @param content - the event's own fields.
* @returns the event ready to write.
*/
function cotEvent(eventType, content) {
	const encoded = JSON.stringify(content);
	lastTimestamp = Math.max(Date.now(), lastTimestamp + 1);
	return {
		event_type: eventType,
		content: encoded.length <= MAX_EVENT_CONTENT_CHARS ? encoded : JSON.stringify({
			...content,
			truncated: true,
			delta: void 0
		}),
		timestamp: String(lastTimestamp)
	};
}
/**
* What one tool call's arguments are worth showing.
*
* The arguments of a file write are the whole file. Putting them in the
* chat means the file's contents are copied into a conversation that
* already has the file on disk, and a chat client renders a megabyte of
* JSON as a wall. What a reader needs from a tool call is which tool ran
* and on what — the path, the command, the query — not the payload.
*
* So the arguments are summarised: the keys whose values identify the
* call are kept, and the ones that carry bulk are replaced by their size.
* The full arguments stay in the session log, where the run can be read
* later.
*/
const SUMMARY_KEYS = [
	"path",
	"file_path",
	"filePath",
	"command",
	"cmd",
	"query",
	"url",
	"pattern",
	"pathPattern",
	"glob",
	"description",
	"name",
	"prompt",
	"old_str",
	"new_str",
	"subagent_type",
	"description"
];
/**
* A parameter this large is described by its size instead of its content: the
* payload is a whole file or a migrated schema, and neither belongs in a card.
*/
const BULK_VALUE_CHARS = 200;
/**
* Summarise one tool call's arguments for the chat.
*
* @param argumentsJson - the arguments as the host delivered them.
* @param maxValueChars - how much of one kept value to show.
* @returns a short description of what the call was for.
*/
function summariseArguments(argumentsJson, maxValueChars = DEFAULT_LIMITS.toolArgChars) {
	let parsed;
	try {
		parsed = JSON.parse(argumentsJson);
	} catch {
		const first = argumentsJson.split("\n")[0]?.trim() ?? "";
		return first.length > maxValueChars ? `${first.slice(0, maxValueChars - 1)}…` : first;
	}
	if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return String(parsed).slice(0, maxValueChars);
	const entries = Object.entries(parsed);
	const kept = [];
	for (const [key, value] of entries) {
		if (!SUMMARY_KEYS.includes(key)) {
			const size = typeof value === "string" ? value.length : JSON.stringify(value)?.length ?? 0;
			if (size > BULK_VALUE_CHARS) kept.push(`${key}: ${size} 字符`);
			continue;
		}
		const text = typeof value === "string" ? value : JSON.stringify(value);
		kept.push(`${key}: ${text.length > maxValueChars ? `${text.slice(0, maxValueChars - 1)}…` : text}`);
	}
	if (kept.length === 0) return `${entries.length} 个参数`;
	return kept.join(" · ");
}
/**
* What one tool result is worth showing.
*
* A command's output is output, not prose: the reader wants to know what
* came back and whether it worked, not to read a thousand lines of it in
* the chat. The head carries the answer; the rest stays in the session log.
* The head is a budget, not a rule — a working session wants enough of it to
* see why a command failed.
* @param text - the tool's output.
* @param lines - how many leading lines to show.
* @param chars - how many characters those lines may take in total.
* @returns the preview, with a marker when more lines exist.
*/
function summariseResult(text, lines = DEFAULT_LIMITS.toolResultLines, chars = DEFAULT_LIMITS.toolResultChars) {
	const trimmed = text.trim();
	if (trimmed === "") return "（无输出）";
	const head = trimmed.split("\n").slice(0, lines).join("\n");
	const bounded = head.length > chars ? `${head.slice(0, chars - 1)}…` : head;
	const total = trimmed.split("\n").length;
	if (total > lines) return `${bounded}\n…（共 ${total} 行，完整结果见会话记录）`;
	return bounded;
}
/**
* Keep one code block's payload inside a single event's JSON budget.
*
* 一次事件的内容上限是 4096 个字符，而 JSON 里换行、引号都要转义——按字符数
* 估算会低估。这里直接量 **序列化之后** 的长度，超了就在行边界上截断：半行
* 代码比不显示更误导。
* @param code - the block's body.
* @param budget - how many encoded characters it may take.
* @returns the body, truncated at a line boundary when it had to be.
*/
function fitCode(code, budget = 3400) {
	const measure = (text) => JSON.stringify(text).length;
	if (measure(code) <= budget) return code;
	const kept = [];
	let used = 0;
	for (const line of code.split("\n")) {
		if (used + measure(line) + 2 > budget) break;
		kept.push(line);
		used += measure(line) + 2;
	}
	kept.push("…（内容过长，已截断，完整内容见会话记录）");
	return kept.join("\n");
}
/**
* What a file-writing tool call actually changed, for the thinking area.
*
* 写文件、改文件的过程，「改了哪儿」才是读者要的信息：只回一句 `已写入` 等于
* 让人去翻会话记录。所以这里把改动本身渲染出来——改文件用 `- 旧行 / + 新行`
* 的 diff 形状，整份写入用 `+ 行`（没有旧内容可比时，全文就是这次改动）。
*
* 只认得出参数形状的工具才走这条路：`old_string/new_string`（edit 类）与
* `content`（write 类）。认不出来的返回 undefined，调用方照旧走结果摘要。
* @param name - the tool's name.
* @param argumentsJson - the call's arguments, as the host delivered them.
* @param maxChars - how much of the change the thinking area shows.
* @returns the change as a code block's body, or undefined when this is not a file change.
*/
function renderToolChange(name, argumentsJson, maxChars = DEFAULT_LIMITS.toolChangeChars) {
	if (!/write|edit|patch|replace/i.test(name)) return void 0;
	let args;
	try {
		const parsed = JSON.parse(argumentsJson);
		if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return void 0;
		args = parsed;
	} catch {
		return;
	}
	const path = [
		args.file_path,
		args.filePath,
		args.path
	].find((value) => typeof value === "string" && value !== "");
	const oldText = [
		args.old_string,
		args.oldStr,
		args.old_str
	].find((value) => typeof value === "string");
	const newText = [
		args.new_string,
		args.newStr,
		args.new_str
	].find((value) => typeof value === "string");
	const content = typeof args.content === "string" ? args.content : void 0;
	let body;
	let label;
	if (oldText !== void 0 && newText !== void 0) {
		body = [...oldText.split("\n").map((line) => `- ${line}`), ...newText.split("\n").map((line) => `+ ${line}`)];
		label = "改动";
	} else if (content !== void 0) {
		body = content.split("\n").map((line) => `+ ${line}`);
		label = "写入全文";
	} else return;
	const header = `${path ?? name} · ${label} · ${body.length} 行`;
	const kept = [];
	let used = header.length;
	for (const line of body) {
		if (used + line.length + 1 > maxChars) break;
		kept.push(line);
		used += line.length + 1;
	}
	if (kept.length === 0) return `${header}\n…（改动太大，前 ${body.length} 行未显示，完整内容见会话记录）`;
	if (kept.length < body.length) kept.push(`…（还有 ${body.length - kept.length} 行，完整内容见会话记录）`);
	return [header, ...kept].join("\n");
}
/**
* How much of a mid-turn message the process shows before eliding it.
*
* A person who pastes a stack trace into a running turn meant it for the
* model, not for the thinking area — and one event's payload is capped anyway
* (4096 characters), so the default stays under it. The head is enough to
* recognise which message turned the run.
*/
/**
* What one mid-turn message says.
* @param data - the `user/message` payload.
* @param maxChars - how much of it the thinking area shows.
* @returns the message's text, bounded.
*/
function userChatMessageText(data, maxChars = DEFAULT_LIMITS.userMessageChars) {
	const parts = [];
	for (const block of data.content) if (block.type === "text" && typeof block.text === "string" && block.text !== "") parts.push(block.text);
	const text = parts.join("\n").trim();
	return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
}
/** The id prefix the banner's text message carries, so consumers can tell it apart. */
const COT_BANNER_PREFIX = "banner-";
/**
* The banner line: `模型（档位） \`工作区\``, as much of it as is known.
*
* **Windows 路径必须包在反引号里。** 这条文本走的是 TEXT_MESSAGE 的 delta，
* 客户端按 Markdown 渲染：裸写 `D:\Desktop` 时反斜杠会被当成转义符吃掉，读者
* 看到的是 `D:Desktop`（2026-11-11 操作者现场报的就是这个）。行内代码不做转义，
* 路径原样显示，也顺便和模型名区分开。
* @param banner - what the run is running as.
* @returns the line, or '' when nothing is known.
*/
function cotBannerText(banner) {
	const parts = [];
	if (banner.model !== void 0 && banner.model !== "") parts.push(banner.effort === void 0 ? banner.model : `${banner.model}（${banner.effort}）`);
	if (banner.workspace !== void 0 && banner.workspace !== "") parts.push(`\`${banner.workspace}\``);
	return parts.join(" · ");
}
/**
* The closing line, as an event the answer half can send.
*
* @param run - the finished run.
* @param failure - the failure detail, empty when the turn succeeded.
* @returns the event carrying the line.
*/
function closingEvent(run, failure) {
	const text = failure === void 0 ? closingLine(run) : `⚠️ 本轮失败 · ${failure}`;
	return {
		type: "assistant/message",
		data: {
			turn: run.turn,
			message: {
				role: "assistant",
				content: [{
					type: "text",
					text
				}]
			}
		}
	};
}
/**
* The line that says the turn is over.
*
* A reader watching twenty-six tool calls scroll past has no way to tell
* that the run ended — the process closes, but nothing says so in words.
* The count and the elapsed time are the two facts a reader wants at that
* moment: how much happened, and how long it took.
*/
function closingLine(run) {
	const parts = [`✅ 本轮完成 · ${run.toolCalls === 0 ? "无工具调用" : `${run.toolCalls} 次工具调用`} · 用时 ${duration(Date.now() - run.startedAt)}`];
	if (run.slowest !== void 0 && run.toolCalls > 1) parts.push(`最慢 ${run.slowest.title} ${duration(run.slowest.ms)}`);
	return parts.join(" · ");
}
/**
* Renderer that shows the process as a native CoT message and leaves the answer
* to `answer`. Falling back is the caller's job: when {@link CotPort.createCot}
* rejects, this renderer reports it and the turn still answers, because the
* answer never depended on the thinking process existing.
* @param port - the CoT operations.
* @param chatId - the owned chat.
* @param options - what to show, and where the answer goes.
* @returns the renderer.
*/
function createCotRenderer(port, chatId, options) {
	const { showProcess, hidden, presentCall, onFailure, answer, limits = DEFAULT_LIMITS, banner } = options;
	let live;
	let aimed;
	/** A target that arrived mid-run; it owns the NEXT turn, never the live one. */
	let pendingAim;
	/**
	* The turn's latest committed text, held because only the LAST one is the
	* answer. An agent narrates between tool calls — "let me look at the packages
	* first" — and every one of those commits would otherwise become its own
	* chat message, which is a wall of replies to a single question. Held at the
	* renderer, not on a run: the answer does not depend on a process existing.
	*/
	let held;
	const closing = /* @__PURE__ */ new Set();
	/** Drain one run's queue, respecting the API's per-call event bound. */
	const drain = async (run) => {
		const handle = await run.opening;
		if (handle === void 0) {
			run.pending.length = 0;
			return;
		}
		while (run.pending.length > 0) {
			const batch = run.pending.splice(0, MAX_EVENTS_PER_WRITE);
			await port.writeCotEvents(handle, batch).catch(onFailure);
		}
	};
	const enqueue = (run, ...events) => {
		run.pending.push(...events);
		run.draining = run.draining.then(() => drain(run)).catch(onFailure);
	};
	/**
	* Open a fresh reasoning block for this run and announce it.
	*
	* The id is per block, not per turn: the protocol creates one reasoning
	* message per START carrying that id, so reusing a turn-wide id turns every
	* later thought into an edit of the first one. The reader then sees the whole
	* turn's thinking piled up at the top, far from the tool call it explains.
	* @param run - the run the block belongs to.
	* @returns the id its deltas must carry.
	*/
	const openReasoning = (run) => {
		run.reasoningBlocks += 1;
		run.reasoningId = `reasoning-${run.turn}-${run.reasoningBlocks}`;
		run.reasoningOpen = true;
		run.reasoningText = "";
		run.reasoningStamped = false;
		const at = clockTime(Date.now());
		run.reasoningPrefix = at === void 0 ? "" : `〔${at}〕 `;
		enqueue(run, cotEvent("REASONING_MESSAGE_START", {
			messageId: run.reasoningId,
			role: "reasoning"
		}));
		return run.reasoningId;
	};
	/**
	* Close the open reasoning block, if any; a no-op otherwise.
	*
	* What was shown is NOT cleared here: the closing `block-end` may arrive
	* after a tool call already closed the block, and it still has to know that
	* its text was delivered as deltas. The next block resets the record.
	*/
	const closeReasoning = (run) => {
		if (!run.reasoningOpen) return;
		run.reasoningOpen = false;
		enqueue(run, cotEvent("REASONING_MESSAGE_END", { messageId: run.reasoningId }));
	};
	/** The run for `turn`, opening one when the turn is new. */
	const ensure = (turn) => {
		if (live !== void 0 && live.turn === turn) return live;
		if (live !== void 0) closeRun(live);
		if (pendingAim !== void 0) {
			aimed = pendingAim;
			pendingAim = void 0;
			answer.aim(aimed);
		}
		live = {
			turn,
			opening: port.createCot(chatId, {
				...aimed === void 0 ? {} : { replyTo: aimed.messageId },
				hidden
			}).catch((error) => {
				onFailure(error);
			}),
			pending: [],
			draining: Promise.resolve(),
			reasoningOpen: false,
			narrations: 0,
			reasoningId: "",
			reasoningBlocks: 0,
			reasoningText: "",
			reasoningStamped: false,
			reasoningPrefix: "",
			finished: false,
			startedAt: Date.now(),
			toolCalls: 0,
			userMessages: 0,
			callStarted: /* @__PURE__ */ new Map(),
			callChanges: /* @__PURE__ */ new Map(),
			lastToolTitle: "",
			slowest: void 0
		};
		enqueue(live, cotEvent("RUN_STARTED", {
			threadId: chatId,
			runId: `turn-${turn}`
		}));
		const said = banner === void 0 ? void 0 : banner();
		const text = said === void 0 ? "" : cotBannerText(said);
		if (text !== "") {
			const messageId = `${COT_BANNER_PREFIX}${turn}`;
			enqueue(live, cotEvent("TEXT_MESSAGE_START", {
				messageId,
				role: "assistant"
			}), cotEvent("TEXT_MESSAGE_CONTENT", {
				messageId,
				delta: text
			}), cotEvent("TEXT_MESSAGE_END", { messageId }));
		}
		return live;
	};
	/** Finish one run, closing whatever it left open. */
	const closeRun = (run, failure) => {
		if (run.finished) return;
		run.finished = true;
		closeReasoning(run);
		answer.handle(closingEvent(run, failure));
		enqueue(run, failure === void 0 ? cotEvent("RUN_FINISHED", {
			threadId: chatId,
			runId: `turn-${run.turn}`,
			status: "done"
		}) : cotEvent("RUN_ERROR", {
			message: failure,
			code: "TURN_FAILED"
		}));
		const settled = run.draining;
		closing.add(settled);
		settled.finally(() => closing.delete(settled));
	};
	return {
		aim(target) {
			if (live !== void 0 && !live.finished) {
				pendingAim = target;
				return;
			}
			aimed = target;
			answer.aim(target);
		},
		handle(event) {
			if (isAssistantMessageEvent(event)) {
				if (stripToolCallMarkup(assistantText(event.data)) === "") return;
				const superseded = held?.turn === event.data.turn ? held.event : void 0;
				held = {
					turn: event.data.turn,
					event
				};
				if (superseded === void 0 || !showProcess || !isAssistantMessageEvent(superseded)) return;
				const run = ensure(event.data.turn);
				const messageId = `text-${run.turn}-${++run.narrations}`;
				enqueue(run, cotEvent("TEXT_MESSAGE_START", {
					messageId,
					role: "assistant"
				}), cotEvent("TEXT_MESSAGE_CONTENT", {
					messageId,
					delta: stripToolCallMarkup(assistantText(superseded.data))
				}), cotEvent("TEXT_MESSAGE_END", { messageId }));
				return;
			}
			if (isTurnEndEvent(event)) answer.handle(event);
			if (isUserChatMessageEvent(event)) {
				if (!showProcess) return;
				if (live === void 0 || live.finished) return;
				const text = userChatMessageText(event.data, limits.userMessageChars);
				if (text === "") return;
				const run = live;
				closeReasoning(run);
				run.userMessages += 1;
				const messageId = `user-${run.turn}-${run.userMessages}`;
				enqueue(run, cotEvent("TEXT_MESSAGE_START", {
					messageId,
					role: "user"
				}), cotEvent("TEXT_MESSAGE_CONTENT", {
					messageId,
					delta: text
				}), cotEvent("TEXT_MESSAGE_END", { messageId }));
				return;
			}
			if (isStepStartEvent(event)) {
				if (!showProcess) return;
				ensure(event.data.turn);
				return;
			}
			if (isAssistantChunkEvent(event)) {
				const { chunk } = event.data;
				if (!showProcess) return;
				if (chunk.type === "reasoning-delta") {
					if (chunk.text === void 0 || chunk.text === "") return;
					const run = ensure(event.data.turn);
					const messageId = run.reasoningOpen ? run.reasoningId : openReasoning(run);
					const text = run.reasoningStamped ? chunk.text : `${run.reasoningPrefix}${chunk.text}`;
					run.reasoningStamped = true;
					run.reasoningText += chunk.text;
					enqueue(run, cotEvent("REASONING_MESSAGE_CONTENT", {
						messageId,
						delta: text
					}));
					return;
				}
				if (chunk.type === "block-end" && chunk.block?.type === "reasoning") {
					const text = chunk.block.text ?? "";
					if (text === "") return;
					const run = ensure(event.data.turn);
					const shown = run.reasoningText;
					if (shown !== "" && (text === shown || text.startsWith(shown) || text.trim() === shown.trim())) {
						const rest = text.trim() === shown.trim() ? "" : text.slice(shown.length);
						if (rest !== "") enqueue(run, cotEvent("REASONING_MESSAGE_CONTENT", {
							messageId: run.reasoningId,
							delta: rest
						}));
						closeReasoning(run);
						run.reasoningText = "";
						return;
					}
					closeReasoning(run);
					const messageId = openReasoning(run);
					enqueue(run, cotEvent("REASONING_MESSAGE_CONTENT", {
						messageId,
						delta: `${run.reasoningPrefix}${text}`
					}));
					run.reasoningStamped = true;
					closeReasoning(run);
					return;
				}
				return;
			}
			if (isToolCallEvent(event)) {
				if (!showProcess) return;
				const run = ensure(event.data.turn);
				const shown = presentCall(event.data.name, event.data.arguments);
				const toolCallId = event.data.callId;
				run.toolCalls += 1;
				const startedAt = Date.now();
				run.callStarted.set(toolCallId, startedAt);
				const change = renderToolChange(event.data.name, event.data.arguments, limits.toolChangeChars);
				if (change !== void 0) run.callChanges.set(toolCallId, change);
				closeReasoning(run);
				const title = subagentTitle(event.data.name, shown.title);
				run.lastToolTitle = title;
				const shownAt = clockTime(startedAt);
				enqueue(run, cotEvent("TOOL_CALL_START", {
					toolCallId,
					icon: TOOL_ICONS[shown.kind ?? ""] ?? "default",
					title: shownAt === void 0 ? title : `${shownAt} · ${title}`,
					toolCallName: event.data.name
				}), cotEvent("TOOL_CALL_ARGS", {
					toolCallId,
					delta: summariseArguments(event.data.arguments, limits.toolArgChars)
				}), cotEvent("TOOL_CALL_END", { toolCallId }));
				return;
			}
			if (isToolResultEvent(event)) {
				if (!showProcess) return;
				const { callId, text } = toolResultText(event.data);
				if (callId === void 0) return;
				const run = ensure(event.data.turn);
				const startedAt = run.callStarted.get(callId);
				run.callStarted.delete(callId);
				const elapsed = startedAt === void 0 ? void 0 : Date.now() - startedAt;
				if (elapsed !== void 0 && (run.slowest === void 0 || elapsed > run.slowest.ms)) run.slowest = {
					title: run.lastToolTitle,
					ms: elapsed
				};
				const took = elapsed === void 0 || elapsed < 1e3 ? "" : `⏱ ${duration(elapsed)} · `;
				const change = run.callChanges.get(callId);
				run.callChanges.delete(callId);
				const shownText = change ?? summariseResult(text, limits.toolResultLines, limits.toolResultChars);
				enqueue(run, cotEvent("TOOL_CALL_RESULT", {
					messageId: `result-${callId}`,
					toolCallId: callId,
					role: "tool",
					content: {
						type: "code",
						code: fitCode(`${change === void 0 ? took : ""}${shownText}`)
					},
					...event.data.error === void 0 ? {} : { error: event.data.error.code }
				}));
				return;
			}
			if (isTurnEndEvent(event)) {
				if (held?.turn === event.data.turn) {
					answer.handle(held.event);
					held = void 0;
				}
				if (pendingAim !== void 0) {
					aimed = pendingAim;
					pendingAim = void 0;
					answer.aim(aimed);
				}
				if (live === void 0 || live.turn !== event.data.turn) return;
				const run = live;
				live = void 0;
				const detail = turnErrorDetail(event.data);
				closeRun(run, detail === "" ? void 0 : detail);
			}
		},
		async close() {
			if (held !== void 0) {
				answer.handle(held.event);
				held = void 0;
			}
			if (live !== void 0) {
				const run = live;
				live = void 0;
				closeRun(run);
			}
			await Promise.allSettled([...closing, answer.close()]);
		}
	};
}
//#endregion
//#region lib/types/chat-workspace.js
/**
* Per-chat working-directory bindings.
*
* A session's cwd is fixed when the session is created, so "switch project"
* means "switch where the NEXT session starts" — the current conversation
* keeps working where it was. That is the only honest semantic here: moving a
* live session would move files under an agent mid-turn.
*
* The binding therefore has to outlive a restart. An operator who points a
* chat at a project once should not have to redo it every time the host comes
* back, and `/new` in that chat must land in the same project again.
*
* Storage is a plain JSON map beside the shared settings, written tmp+rename so
* a reader never sees a torn file.
* @module dsh-lark-bridge/chat-workspace
*/
const FILE_NAME$1 = "chat-workspaces.json";
/** Absolute path of the per-chat binding file (`$DSH_HOME/dsh-lark-bridge/…`). */
function chatWorkspaceFile(home) {
	return path.join(syncDir(home), FILE_NAME$1);
}
/**
* Read every binding, or `{}` when the file is absent or unreadable.
*
* A corrupt file reads as empty rather than throwing: a broken convenience map
* must not stop the bridge from serving chats, and the next write replaces it.
*
* @param home - harness home override, for tests.
* @returns chat id → absolute directory.
*/
async function readChatWorkspaces(home) {
	let raw;
	try {
		raw = await fsp.readFile(chatWorkspaceFile(home), "utf8");
	} catch {
		return {};
	}
	try {
		const parsed = JSON.parse(raw);
		if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
		const out = {};
		for (const [chatId, dir] of Object.entries(parsed)) if (typeof dir === "string" && dir !== "") out[chatId] = dir;
		return out;
	} catch {
		return {};
	}
}
/**
* Bind one chat to a directory, or clear its binding with `null`.
*
* Read-modify-write: two chats binding at once must not drop each other, and
* the file is small enough that holding the whole map is free.
*
* @param chatId - the chat whose binding changes.
* @param dir - absolute directory, or `null` to fall back to the deployment cwd.
* @param home - harness home override, for tests.
*/
async function writeChatWorkspace(chatId, dir, home) {
	const current = await readChatWorkspaces(home);
	if (dir === null) delete current[chatId];
	else current[chatId] = dir;
	const file = chatWorkspaceFile(home);
	await fsp.mkdir(path.dirname(file), { recursive: true });
	const tmp = `${file}.${process.pid}.tmp`;
	await fsp.writeFile(tmp, `${JSON.stringify(current, null, 2)}\n`, { mode: 384 });
	await fsp.rename(tmp, file);
}
//#endregion
//#region lib/types/authorization.js
/**
* Who may drive this channel's agents and answer their approval questions.
*
* The platform owns the outer boundary. An app's visibility scope decides who
* in the tenant can reach the bot at all — for direct messages that IS the
* authorization decision, made in the developer console — and a group is a room
* someone deliberately put the bot in. This plugin therefore narrows rather
* than gates: every list here is empty by default and only restricts when a
* deployment fills it in.
* @module dsh-lark-bridge/authorization
*/
/**
* Resolve the narrowing rules from configuration.
* @param config - resolved plugin configuration.
* @returns the channel's authorization rules.
*/
function resolveAuthorization(config) {
	return {
		directSenders: new Set(config.senderAllowlist),
		groups: new Set(config.groupAllowlist),
		approvers: new Set(config.approvers)
	};
}
/**
* State the channel's reach once, for the operator, at startup — who it will
* serve is a fact worth seeing next to the fact that it runs a shell.
* @param authorization - the channel's authorization rules.
* @returns one console line describing that reach.
*/
function describeAuthorization(authorization) {
	return `dsh-lark-bridge: ${authorization.directSenders.size === 0 ? "direct messages: anyone the app is visible to (narrow with senderAllowlist)" : `direct messages: ${[...authorization.directSenders].join(", ")}`}; ${authorization.groups.size === 0 ? "groups: any group the bot is added to, when @-mentioned" : `groups: ${[...authorization.groups].join(", ")}`}; ${authorization.approvers.size === 0 ? "approvals: anyone who may drive that chat" : `approvals: ${[...authorization.approvers].join(", ")}`}`;
}
/**
* Whether one inbound message may drive this channel.
* @param authorization - the channel's authorization rules.
* @param subject - the message's sender, chat, and chat kind.
* @returns the refusal reason for the operator log, or undefined when allowed.
*/
function refuseMessage(authorization, subject) {
	if (subject.chatType === "p2p") {
		if (authorization.directSenders.size === 0) return void 0;
		return authorization.directSenders.has(subject.senderId) ? void 0 : `sender ${subject.senderId} is not in senderAllowlist`;
	}
	if (authorization.groups.size > 0 && !authorization.groups.has(subject.chatId)) return `group ${subject.chatId} is not in groupAllowlist`;
}
/**
* Whether one card click may settle an approval. With no configured approvers,
* whoever may drive that chat may also answer it — in a group that is the room.
* Narrow it with `approvers` when an escalation should need a named human.
* @param authorization - the channel's authorization rules.
* @param click - the clicking operator, and the chat the click came from.
* @param pending - the chat the approval card was published to, and its kind.
* @returns the refusal reason, or undefined when the click counts.
*/
function refuseApprovalClick(authorization, click, pending) {
	if (click.chatId !== pending.chatId) return `click from chat ${click.chatId} does not match the card's chat ${pending.chatId}`;
	if (click.operatorId === void 0) return "the click carries no operator id";
	if (authorization.approvers.size > 0) return authorization.approvers.has(click.operatorId) ? void 0 : `operator ${click.operatorId} is not in approvers`;
	return refuseMessage(authorization, {
		senderId: click.operatorId,
		chatId: pending.chatId,
		chatType: pending.chatType
	});
}
//#endregion
//#region lib/types/chronicle.js
/**
* Fire-and-forget posting of accepted inbound messages to an external
* chronicle ledger. Contract: the ledger is best-effort by design — a down or
* slow endpoint must never delay, fail, or otherwise influence message
* handling. The bridge does not await, retry, or queue: one POST attempt with
* a short timeout, failures logged on the operator console.
*/
const postChronicle = (endpoint, payload, log = () => {}) => {
	if (!endpoint) return;
	try {
		fetch(endpoint, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(payload),
			signal: AbortSignal.timeout(3e3),
			keepalive: true
		}).then((r) => {
			if (!r.ok) log(`dsh-lark-bridge: chronicle post failed: HTTP ${r.status}`);
		}).catch((e) => log(`dsh-lark-bridge: chronicle post failed: ${String(e)}`));
	} catch (e) {
		log(`dsh-lark-bridge: chronicle post failed: ${String(e)}`);
	}
};
//#endregion
//#region lib/types/briefing.js
/**
* Session-start briefing injection: prepend a situation file's contents to
* the FIRST user message of each session (per process lifetime). This gives
* every chat agent ambient situational awareness — who the user is, what is
* in flight across the fleet — without trusting model cooperation to fetch it.
*
* Contract: read errors are logged and degrade to "no briefing"; the file is
* small and re-read per injection so external refreshers are picked up live.
*
* The read is ASYNC on purpose. This file can live on a bridged filesystem
* (a Windows path under /mnt), where a synchronous read stalls the whole event
* loop — no replies, no logs, no HTTP — until the mount answers. Awaiting it
* keeps a slow mount from freezing the channel.
*/
const briefedSessions = /* @__PURE__ */ new Set();
async function briefingPrefix(file, sessionId, log) {
	if (!file) return "";
	const key = `${file}\u0000${sessionId}`;
	if (briefedSessions.has(key)) return "";
	briefedSessions.add(key);
	try {
		const text = (await readFile(file, "utf-8")).trim();
		if (text === "") return "";
		return `[System briefing — auto-injected context]\n${text}\n[/System briefing]\n\n`;
	} catch (e) {
		log(`dsh-lark-bridge: briefing read failed: ${String(e)}`);
		return "";
	}
}
//#endregion
//#region lib/types/subagent-card.js
/**
* Tracks subagent children for one chat session and renders them as a single
* updatable Feishu interactive card. One card shows ALL live children; each
* status change re-renders the card in place.
*
* 2026-09-15 — live content. Before this, the card only ever showed
* `label — status`, and in practice it never appeared at all: the bridge built
* it from `subagent/descriptor`, which 0.1.5 appends **into the child's own
* session** (`subagent-in-process-driver/src/index.ts` attachDescriptorAppend),
* so a parent-session subscriber never sees it. What the parent session does
* receive is `subagent/catalog` (`subagent/src/catalog.ts` establishCatalogChild
* → `parent.append`), carrying `childId / childCreatedAt / mode / label`.
* This module is keyed by that `childId`, and carries the child's latest
* observed activity so a reader can tell what a subagent is doing without
* leaving the chat.
* @module dsh-lark-bridge/subagent-card
*/
function createTracker() {
	return {
		entries: /* @__PURE__ */ new Map(),
		frozenIds: []
	};
}
/** Collapse whitespace and clip, so one line stays one line on a phone. */
function clipActivity(text, max = 68) {
	const flat = text.replace(/\s+/g, " ").trim();
	return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}
/**
* Register (or refresh) one child. Idempotent: `subagent/catalog` may be
* re-delivered on replay/reconnect, and re-adding must not spawn a second row.
*/
function addEntry(state, id, descriptor, now = Date.now()) {
	const existing = state.entries.get(id);
	if (existing !== void 0) return existing;
	const entry = {
		id,
		label: descriptor.label ?? `子代理 ${state.entries.size + 1}`,
		mode: descriptor.mode === "continuable" ? "continuable" : "one-shot",
		status: "running",
		startedAt: now,
		recent: [],
		chunks: 0,
		toolCalls: 0,
		messages: 0
	};
	state.entries.set(id, entry);
	return entry;
}
/**
* 从一句话里认出 `8/23`、`12 / 40`、`已完成 3/7` 这样的进度。
*
* 只在两部分都像「小数目」时才认，避免把 `2026/11` 这样的日期、`8/23 区`
* 之外的比例数字（比如 URL、版本号、分数）误当进度。取最后出现的那一个，
* 因为子代理通常把最新进度放在句末。
* @param text - 子代理的一句话。
* @returns 认出来的进度，认不出时为 undefined。
*/
function parseProgress(text) {
	const matches = [...text.matchAll(/(?<![A-Za-z0-9._-])(\d{1,4})\s*\/\s*(\d{1,4})(?![\d:.])/g)];
	for (let index = matches.length - 1; index >= 0; index -= 1) {
		const done = Number(matches[index][1]);
		const total = Number(matches[index][2]);
		if (total < 2 || done > total) continue;
		if (total <= 2 && !/已完成|已处理|进度|完成|处理/.test(text)) continue;
		return {
			done,
			total
		};
	}
}
/**
* Fold one observed activity sample into a child's row. Returns the entry, or
* undefined when the id is unknown (an unattributable frame must not invent a
* row — see the attribution rule in bridge.ts).
*/
function markActivity(state, id, text, now = Date.now(), kind = "tool") {
	const entry = state.entries.get(id);
	if (entry === void 0) return void 0;
	if (kind === "tool") entry.toolCalls += 1;
	else entry.messages += 1;
	const clipped = clipActivity(text);
	if (clipped !== "") {
		entry.lastActivity = clipped;
		if (entry.recent[entry.recent.length - 1] !== clipped) {
			entry.recent.push(clipped);
			if (entry.recent.length > 5) entry.recent.splice(0, entry.recent.length - 5);
		}
		const progress = parseProgress(clipped);
		if (progress !== void 0 && (entry.progress === void 0 || progress.done >= entry.progress.done)) entry.progress = progress;
	}
	entry.chunks += 1;
	entry.lastAt = now;
	return entry;
}
function settleEntry(state, id, stopReason, now = Date.now(), failureDetail) {
	const e = state.entries.get(id);
	if (!e) return void 0;
	if (stopReason === "completed") e.status = "completed";
	else if (stopReason === "aborted") e.status = "aborted";
	else if (stopReason === "max-tokens") e.status = "max-tokens";
	else e.status = "error";
	e.endedAt = now;
	e.stopReason = stopReason;
	if (failureDetail !== void 0 && failureDetail.trim() !== "") e.failureDetail = clipActivity(failureDetail, 100);
	return e;
}
/**
* 从结束事件里捞出「它最后说了什么」，作为失败原因。
*
* `SubagentEndData.lastAssistantMessage` 是子代理最后一轮助手消息的原始内容
* 块数组；失败时这段文字通常就是错误原文或它卡住的地方。取不到就退回
* `stopReason` 的枚举字面量——有总比只标一个 ❌ 强。
* @param info - `subagent/end` 的载荷。
* @returns 可以直接写进面板的一行话；没有任何线索时为空串。
*/
function failureText(info) {
	const blocks = info.lastAssistantMessage;
	if (Array.isArray(blocks)) {
		const text = blocks.filter((block) => typeof block === "object" && block !== null).filter((block) => block.type === "text" && typeof block.text === "string").map((block) => block.text).join("\n").trim();
		if (text !== "") return text.split("\n").map((line) => line.trim()).find((line) => line !== "") ?? "";
	}
	return "";
}
/**
* 一行「做过多少事」的纵深，避免每个子代理看起来都一样厚。
* @param entry - 一个子代理。
* @returns 形如 `已做 42 步 · 3 段发言`；刚开始时为空串。
*/
function volumeText(entry) {
	const parts = [];
	if (entry.toolCalls > 0) parts.push(`${entry.toolCalls} 步`);
	if (entry.messages > 0) parts.push(`${entry.messages} 段发言`);
	return parts.length === 0 ? "" : `已做 ${parts.join(" · ")}`;
}
/**
* The one-message summary a finished child posts.
*
* The panel row already answers「还在跑吗」; this answers「它到底做出了什么」,
* which is the question the reader actually has (and what the old bare
* `✅ 子任务结束 [id]` line never did). Deliberately bounded to the last few
* lines — a child is summarised, never replayed.
*/
function deliveryText(entry, now = Date.now()) {
	const work = volumeText(entry);
	const head = `${statusMark(entry.status)}【子代理${statusText(entry.status)}】${entry.label} · ${elapsedText(entry.startedAt, entry.endedAt ?? now)}${work === "" ? "" : ` · ${work}`}`;
	const lines = [head];
	if (entry.failureDetail !== void 0 && (entry.status === "error" || entry.status === "max-tokens")) lines.push(`　　⚠️ ${entry.failureDetail}`);
	const tail = entry.recent.slice(-3).map((l) => `　　↳ ${l}`);
	return [
		head,
		...lines.slice(1),
		...tail
	].join("\n");
}
/** Children still running — the window an unattributable frame may fall into. */
function runningEntries(state) {
	return [...state.entries.values()].filter((e) => e.status === "running");
}
/** Settle every still-running one-shot child once the spawning turn is over.
*
* One-shot children are driven inside the tool call that spawned them, so a
* parent `turn/end` means they can no longer progress. `continuable` children
* survive between turns by design — their status is left alone.
*/
function settleRunningOneShots(state, now = Date.now()) {
	let n = 0;
	for (const e of state.entries.values()) {
		if (e.status !== "running" || e.mode !== "one-shot") continue;
		e.status = "completed";
		e.endedAt = now;
		n += 1;
	}
	return n;
}
function statusMark(s) {
	switch (s) {
		case "completed": return "✅";
		case "aborted": return "⏹️";
		case "error": return "❌";
		case "max-tokens": return "⛔";
		default: return "⏳";
	}
}
function statusText(s) {
	switch (s) {
		case "completed": return "完成";
		case "aborted": return "已中止";
		case "error": return "出错";
		case "max-tokens": return "超长截断";
		default: return "进行中";
	}
}
function elapsedText(from, to) {
	const sec = Math.max(0, Math.round((to - from) / 1e3));
	if (sec < 60) return `${sec}秒`;
	const m = Math.floor(sec / 60), s = sec % 60;
	if (m < 60) return s === 0 ? `${m}分` : `${m}分${s}秒`;
	return `${Math.floor(m / 60)}小时${m % 60}分`;
}
/**
* 面板行的排序键：先按「有多需要你管」，再按时间。
*
* 原来按加入顺序排，结果是跑完的压在还在跑的上面——五个子代理里两个还在干，
* 那两个被挤到最底下，得往下翻才看得见。面板的全部意义是「现在谁在干什么」，
* 所以进行中必须在上；失败的排更前，因为那是唯一可能需要人介入的。
*/
function sortKey(entry) {
	switch (entry.status) {
		case "error": return 0;
		case "max-tokens": return 1;
		case "running": return 2;
		case "aborted": return 3;
		case "completed": return 4;
	}
}
/**
* 一行里那串「进度信息」：显式进度 > 心跳 > 时长。
*
* 时长只在没有任何进度可报时才当主角——它只说明「跑了多久」，说明不了
* 「进展如何」，而后者才是读者关心的。
* @param entry - 一个子代理。
* @param now - 当前时间。
* @returns 形如 `▓▓▓░░ 8/23 · 5分12秒`。
*/
function progressLine(entry, now) {
	const end = entry.endedAt ?? now;
	const elapsed = elapsedText(entry.startedAt, end);
	if (entry.status !== "running") return elapsed;
	if (entry.progress !== void 0) {
		const { done, total } = entry.progress;
		return `${progressBar(done, total)} ${done}/${total} · ${elapsed}`;
	}
	if (entry.lastAt !== void 0) {
		const quiet = now - entry.lastAt;
		if (quiet >= 12e4) return `${elapsed} · ⚠️ 已 ${elapsedText(entry.lastAt, now)}无新动静`;
		if (quiet >= 3e4) return `${elapsed} · 最近动作 ${elapsedText(entry.lastAt, now)}前`;
	}
	return elapsed;
}
/** 五格进度条：一眼看出大概走到哪，不追求精确。 */
function progressBar(done, total, width = 5) {
	if (total <= 0) return "";
	const filled = Math.max(0, Math.min(width, Math.round(done / total * width)));
	return `${"▓".repeat(filled)}${"░".repeat(width - filled)}`;
}
/**
* 一个子代理在卡片上占的那几行。
* @param entry - 一个子代理。
* @param now - 当前时间。
* @param verbose - 是否展开第二行（最近动作 + 纵深）。
* @returns Markdown 行数组。
*/
function renderEntry(entry, now, verbose) {
	const lines = [` ${entry.status === "running" && entry.lastAt !== void 0 && now - entry.lastAt >= 12e4 ? "🟡" : statusMark(entry.status)} **${entry.label}** · ${statusText(entry.status)} · ${progressLine(entry, now)}`];
	if (entry.status === "error" || entry.status === "max-tokens") {
		if (entry.failureDetail !== void 0) lines.push(`　　⚠️ ${entry.failureDetail}`);
		else if (entry.stopReason !== void 0) lines.push(`　　⚠️ ${entry.stopReason}`);
		else if (entry.lastActivity !== void 0) lines.push(`　　↳ ${entry.lastActivity}`);
		const volume = volumeText(entry);
		if (volume !== "") lines.push(`　　${volume}`);
		return lines;
	}
	if (!verbose) return lines;
	if (entry.lastActivity !== void 0) lines.push(`　　↳ ${entry.lastActivity}`);
	const volume = volumeText(entry);
	if (volume !== "") lines.push(`　　${volume}`);
	return lines;
}
/**
* 收尾统计。
*
* 原来只写「N 结束 / M 进行中」，五个里两个失败扫一眼以为三个都好。失败必须
* 单独报，它跟「完成」不是一回事。
* @param state - 面板状态。
* @returns 形如 `3 完成 · 1 失败 · 2 在跑`。
*/
function summaryText(state) {
	if (state.entries.size === 0) return "";
	let completed = 0, running = 0, failed = 0, other = 0;
	for (const entry of state.entries.values()) if (entry.status === "completed") completed += 1;
	else if (entry.status === "running") running += 1;
	else if (entry.status === "error" || entry.status === "max-tokens") failed += 1;
	else other += 1;
	const parts = [];
	if (completed > 0) parts.push(`${completed} 完成`);
	if (failed > 0) parts.push(`${failed} 失败`);
	if (other > 0) parts.push(`${other} 中止`);
	if (running > 0) parts.push(`${running} 在跑`);
	return parts.join(" · ");
}
function render(state, now = Date.now()) {
	const all = [...state.entries.values()].sort((a, b) => {
		const byStatus = sortKey(a) - sortKey(b);
		if (byStatus !== 0) return byStatus;
		if (a.status === "running") return b.startedAt - a.startedAt;
		return (b.endedAt ?? 0) - (a.endedAt ?? 0);
	});
	const live = all.filter((e) => e.status === "running" || e.status === "error" || e.status === "max-tokens");
	const done = all.filter((e) => e.status === "completed" || e.status === "aborted");
	const shownDone = done.length <= 3 ? done : done.slice(0, 3);
	const sections = [];
	if (live.length > 0) {
		const body = live.flatMap((e) => renderEntry(e, now, true)).join("\n");
		sections.push({
			tag: "div",
			text: {
				tag: "lark_md",
				content: body
			}
		});
	}
	if (shownDone.length > 0) {
		const body = shownDone.flatMap((e) => renderEntry(e, now, false)).join("\n");
		sections.push({ tag: "hr" });
		sections.push({
			tag: "div",
			text: {
				tag: "lark_md",
				content: body
			}
		});
	}
	if (shownDone.length < done.length) sections.push({
		tag: "div",
		text: {
			tag: "lark_md",
			content: `　　…另有 ${done.length - shownDone.length} 个已结束的子代理未列出`
		}
	});
	if (sections.length === 0) sections.push({
		tag: "div",
		text: {
			tag: "lark_md",
			content: "（无子任务）"
		}
	});
	const running = runningEntries(state).length;
	const failed = all.filter((e) => e.status === "error" || e.status === "max-tokens").length;
	const stalled = all.filter((e) => e.status === "running" && e.lastAt !== void 0 && now - e.lastAt >= 12e4).length;
	const summary = summaryText(state);
	if (summary !== "") {
		sections.push({ tag: "hr" });
		sections.push({
			tag: "div",
			text: {
				tag: "lark_md",
				content: `**${summary}**`
			}
		});
	}
	const template = failed > 0 ? "red" : stalled > 0 ? "orange" : running > 0 ? "purple" : "grey";
	const flags = [];
	if (failed > 0) flags.push(`${failed} 失败`);
	if (stalled > 0) flags.push(`${stalled} 疑似卡住`);
	return {
		config: { wide_screen_mode: true },
		header: {
			template,
			title: {
				tag: "plain_text",
				content: flags.length === 0 ? `🧑‍💻 多代理执行面板（${running} 在跑）` : `🧑‍💻 多代理执行面板（${running} 在跑 · ${flags.join(" · ")}）`
			}
		},
		elements: sections
	};
}
/**
* 把一张已经不再接管的卡片改写成「冻结快照」。
*
* `/panel` 之后旧卡停止更新，但它在聊天里还留着。如果就那样放着，它还顶着
* 「3 在跑」的旧画面，读者分不清哪张卡是活的——这比没有卡更糟。所以给它换
* 一个说清楚身份和时间的标题，并把配色转灰：不删（传输层没有撤回能力，而且
* 快照能看出那一刻的状态），但要让人一眼知道「这不是最新的」。
* @param state - 面板状态（用冻结那一刻的内容渲染）。
* @param frozenAt - 冻结的时刻，epoch 毫秒。
* @returns 供 `updateCard` 使用的卡片。
*/
function renderFrozen(state, frozenAt) {
	const body = render(state, frozenAt);
	const summary = summaryText(state);
	const banner = `📼 **这是 ${new Date(frozenAt).toLocaleString("zh-CN", {
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		hour12: false
	})} 的快照**，已停止更新。发 \`/panel\` 可再要一张最新的。`;
	return {
		config: body.config,
		header: {
			template: "grey",
			title: {
				tag: "plain_text",
				content: `📼 多代理执行面板 · 历史快照${summary === "" ? "" : `（${summary}）`}`
			}
		},
		elements: [
			{
				tag: "div",
				text: {
					tag: "lark_md",
					content: banner
				}
			},
			{ tag: "hr" },
			...body.elements
		]
	};
}
/** A fresh card state for one team. */
function createTeamState(teamId) {
	return {
		teamId,
		members: /* @__PURE__ */ new Map(),
		tasks: /* @__PURE__ */ new Map(),
		messages: /* @__PURE__ */ new Map()
	};
}
/**
* Fold a member snapshot into the state.
* @param state - the card state to update.
* @param member - the member as the host recorded it.
*/
function addTeamMember(state, member) {
	state.members.set(member.id, {
		id: member.id,
		name: member.name,
		description: member.description,
		provider: member.provider,
		phase: member.phase,
		...member.error === void 0 ? {} : { error: member.error }
	});
}
/**
* Fold a shared-task snapshot into the state.
* @param state - the card state to update.
* @param task - the task as the host recorded it.
*/
function addTeamTask(state, task) {
	state.tasks.set(task.id, {
		id: task.id,
		subject: task.subject,
		description: task.description,
		status: task.status,
		...task.ownerId === void 0 ? {} : { ownerId: task.ownerId },
		blockedBy: [...task.blockedBy]
	});
}
/**
* Fold a queued mailbox message into the state.
* @param state - the card state to update.
* @param message - the message as the host recorded it.
*/
function addTeamMessage(state, message) {
	state.messages.set(message.id, {
		id: message.id,
		senderName: message.senderName,
		targetId: message.targetId,
		content: teamContentText(message.content),
		delivered: false
	});
	while (state.messages.size > 20) {
		const oldest = state.messages.keys().next();
		if (oldest.done === true) break;
		state.messages.delete(oldest.value);
	}
}
/**
* The prefix the team package puts on a relayed message's first block.
*
* The sender's own name is in it, and the rest of the message follows in the
* blocks after it, so the prefix is removed rather than shown twice.
*/
const RELAY_PREFIX = /^Team message from ([^:]+):\s*/;
/**
* Fold a message a teammate relayed into the state.
*
* The team package does not record a mailbox event when one member messages
* another; it steers the message into the target's inbox, and it arrives as
* a `user/message` whose source names the sender. The name is resolved
* against the roster, because the event carries the sender's session id.
* @param state - the card state to update.
* @param message - the relayed message, as the host delivered it.
* @param senderSessionId - the session that sent it.
*/
function addTeamRelayMessage(state, message, senderSessionId) {
	const raw = teamContentText(message.content);
	const match = RELAY_PREFIX.exec(raw);
	const senderName = match?.[1] ?? (senderSessionId === void 0 ? "队友" : state.members.get(senderSessionId)?.name ?? "队友");
	const content = match === null ? raw : raw.slice(match[0].length);
	state.messages.set(message.id, {
		id: message.id,
		senderName,
		targetId: senderSessionId ?? "",
		content,
		delivered: true
	});
	while (state.messages.size > 20) {
		const oldest = state.messages.keys().next();
		if (oldest.done === true) break;
		state.messages.delete(oldest.value);
	}
}
/**
* Mark a message as acknowledged by the session that recorded it.
* @param state - the card state to update.
* @param messageId - the acknowledged message.
*/
function markTeamMessageDelivered(state, messageId) {
	const message = state.messages.get(messageId);
	if (message === void 0) return;
	state.messages.set(messageId, {
		...message,
		delivered: true
	});
}
/**
* The text of a message, flattened from the host's content blocks.
* @param blocks - the content blocks the host recorded.
* @returns one line of readable text.
*/
function teamContentText(blocks) {
	const parts = [];
	for (const block of blocks) if (typeof block?.text === "string" && block.text !== "") parts.push(block.text);
	return parts.join("\n");
}
/** The mark a member's phase is shown with. */
function memberMark(phase) {
	if (phase === "active") return "🟢";
	if (phase === "failed") return "🔴";
	return "⏳";
}
/** The text a member's phase is shown with. */
function memberPhaseText(phase) {
	if (phase === "active") return "在岗";
	if (phase === "failed") return "失败";
	return "准备中";
}
/** The mark a task's status is shown with. */
function taskMark(status) {
	if (status === "completed") return "✅";
	if (status === "in_progress") return "🔨";
	if (status === "deleted") return "🗑️";
	return "⏳";
}
/**
* Render the card for one team.
* @param state - the card state.
* @returns the card object the transport sends.
*/
function renderTeamCard(state) {
	const memberRows = [];
	for (const member of state.members.values()) {
		const detail = member.description === "" ? member.provider : `${member.description}`;
		const failure = member.error === void 0 ? "" : `（${member.error}）`;
		memberRows.push(` ${memberMark(member.phase)} **${member.name}** · ${memberPhaseText(member.phase)} · ${detail}${failure}`);
	}
	const taskRows = [];
	for (const task of state.tasks.values()) {
		if (task.status === "deleted") continue;
		const blocked = task.blockedBy.length === 0 ? "" : ` · 被 ${task.blockedBy.length} 项阻塞`;
		taskRows.push(` ${taskMark(task.status)} **${task.subject}**${blocked}`);
	}
	const messageRows = [];
	for (const message of state.messages.values()) {
		const mark = message.delivered ? "📨" : "📥";
		messageRows.push(` ${mark} ${message.senderName}: ${message.content}`);
	}
	const elements = [];
	elements.push({
		tag: "div",
		text: {
			tag: "lark_md",
			content: memberRows.length === 0 ? "（暂无成员）" : memberRows.join("\n")
		}
	});
	if (taskRows.length > 0) elements.push({
		tag: "div",
		text: {
			tag: "lark_md",
			content: `**共享任务**\n${taskRows.join("\n")}`
		}
	});
	if (messageRows.length > 0) elements.push({
		tag: "div",
		text: {
			tag: "lark_md",
			content: `**往来消息**\n${messageRows.join("\n")}`
		}
	});
	const active = [...state.members.values()].filter((member) => member.phase === "active").length;
	const running = [...state.tasks.values()].filter((task) => task.status === "in_progress").length;
	return {
		config: { wide_screen_mode: true },
		header: {
			template: running > 0 ? "purple" : "grey",
			title: {
				tag: "plain_text",
				content: `👥 团队面板（${active} 在岗 / ${running} 进行中）`
			}
		},
		elements
	};
}
//#endregion
//#region lib/types/i18n.js
/**
* Bilingual command descriptions for the slash panel and `/help`.
*
* The host commands (dsh: goal, compact, feedback, …) ship English
* descriptions; the bridge's own commands were written Chinese-first. Both
* surfaces — the Feishu `/` panel and the `/help` listing — present the same
* commands, so one table keeps them in step and lets a deployment pick its
* language: the international Lark console (`open.larksuite.com`) gets
* English, the domestic Feishu one (`open.feishu.cn`) gets Chinese, and
* `locale: zh|en` in the profile forces either.
* @module dsh-lark-bridge/i18n
*/
/**
* Bridge-owned commands and the dsh host commands a chat profile composes
* (goal, compact, feedback). Anything the roster adds without an entry here
* falls back to its own description, verbatim.
*/
const COMMAND_DESCRIPTIONS = {
	stop: {
		zh: "停止当前任务",
		en: "Stop the current task"
	},
	restart: {
		zh: "重启服务进程（需部署侧配置）",
		en: "Restart the host process (deployment-configured)"
	},
	preset: {
		zh: "查看/切换模式（标准/PTC/极简/创造）",
		en: "View or switch mode (standard/PTC/minimal/cordis)"
	},
	sessions: {
		zh: "查看本聊天的会话历史",
		en: "View this chat’s session history"
	},
	session: {
		zh: "查看当前会话详情（身份/模型/规模/位置）",
		en: "Inspect the current session (identity/model/size/location)"
	},
	tools: {
		zh: "查看/禁用/恢复工具",
		en: "View, deny, or allow tools"
	},
	schedules: {
		zh: "查看/管理定时任务（详情·立刻跑·改·删）",
		en: "View or manage scheduled tasks (detail · run now · edit · delete)"
	},
	jobs: {
		zh: "查看本会话的后台任务",
		en: "View this session’s background jobs"
	},
	context: {
		zh: "查看上下文占用分布（含各工具明细）",
		en: "Context occupancy, with per-tool detail"
	},
	skills: {
		zh: "查看可用 skills / 查看某个 skill",
		en: "List skills / inspect one skill"
	},
	model: {
		zh: "查看/切换默认模型",
		en: "View or switch the default model"
	},
	think: {
		zh: "查看/设置本会话的思考强度（立即生效）",
		en: "View or change this session’s reasoning effort (applies immediately)"
	},
	ws: {
		zh: "查看已注册的工作区目录",
		en: "List registered workspaces"
	},
	plugins: {
		zh: "查看已部署的插件及运行状态",
		en: "List deployed plugins and status"
	},
	audit: {
		zh: "查看本会话的操作审计",
		en: "View this session’s operation audit"
	},
	balance: {
		zh: "查询 DeepSeek API 余额（含当前峰谷时段）",
		en: "Query the DeepSeek API balance (with the live peak/off-peak phase)"
	},
	manual: {
		zh: "完整使用说明",
		en: "The full user guide"
	},
	config: {
		zh: "查看桥的当前配置",
		en: "View the bridge’s current configuration"
	},
	bot: {
		zh: "桥管理：状态/设置/账号/同步/设备（set · unset · peers · sync-plugins · account · export · import · devices · retire · activate · name，发 /bot 看用法）",
		en: "Bridge admin: status/settings/accounts/sync/devices (set · unset · peers · sync-plugins · account · export · import · devices · retire · activate · name — send /bot for usage)"
	},
	help: {
		zh: "显示可用命令",
		en: "Show available commands"
	},
	goal: {
		zh: "查看/设置目标",
		en: "Set or view the goal"
	},
	compact: {
		zh: "压缩较早的对话历史",
		en: "Compact older conversation history"
	},
	feedback: {
		zh: "提交本次会话反馈",
		en: "Record feedback about this session"
	},
	plan: {
		zh: "进入/退出计划模式",
		en: "Enter or leave plan mode"
	},
	export: {
		zh: "导出本会话记录",
		en: "Export this session"
	},
	clear: {
		zh: "清空当前上下文",
		en: "Clear the current context"
	},
	new: {
		zh: "新开会话",
		en: "Start a new session"
	},
	resume: {
		zh: "切回本聊天的历史会话",
		en: "Switch this chat to a stored session"
	},
	panel: {
		zh: "把子代理面板重新发到最下面",
		en: "Repost the subagent panel at the bottom"
	},
	settings: {
		zh: "查看/修改设置",
		en: "View or change settings"
	},
	permission: {
		zh: "查看权限模式",
		en: "View permission mode"
	},
	schedule: {
		zh: "管理定时任务",
		en: "Manage scheduled tasks"
	},
	sessions_alt: {
		zh: "查看会话",
		en: "View sessions"
	}
};
/**
* Resolve one command's description for a locale.
* @param name - the command name (without slash).
* @param locale - the target language.
* @param fallback - the host's own description, used when this table has no
* entry for the command.
* @returns the description to show.
*/
function describeCommand(name, locale, fallback) {
	const entry = COMMAND_DESCRIPTIONS[name];
	if (entry === void 0) return fallback;
	return locale === "en" ? entry.en : entry.zh;
}
/** Heading for the `/help` listing. */
function helpHeading(locale) {
	return locale === "en" ? "**Available commands**" : "**可用命令**";
}
//#endregion
//#region lib/types/pricing.js
/**
* DeepSeek API peak/off-peak billing awareness.
*
* DeepSeek's official API bills in two phases: peak hours cost DOUBLE the
* off-peak ("空闲") rate. Peak = Beijing-time weekdays 09:00–12:00 and
* 14:00–18:00; everything else — lunch break, evenings, weekends — bills at
* the half rate (official pricing page footnote, verified 2026-09-09 against
* api-docs.deepseek.com/zh-cn/quick_start/pricing).
*
* The fleet runs on this billing, so the model and the human should both see
* which phase is live RIGHT NOW: the model gets it as a prompt section (it
* can schedule deferrable heavy work into the off-peak windows), and the
* first-contact guide states it in one line. All math runs in Asia/Shanghai
* wall clock regardless of the host machine's timezone.
* @module dsh-lark-bridge/pricing
*/
/** Beijing wall-clock parts, derived without timezone-dependent host state. */
function beijingParts(now) {
	const parts = new Intl.DateTimeFormat("en-GB", {
		timeZone: "Asia/Shanghai",
		weekday: "short",
		hour: "2-digit",
		minute: "2-digit",
		hour12: false
	}).formatToParts(now);
	const get = (type) => parts.find((part) => part.type === type)?.value ?? "";
	const weekdayShort = get("weekday");
	const hour = Number(get("hour"));
	const minute = Number(get("minute"));
	return {
		weekdayShort,
		minutes: Number.isNaN(hour) || Number.isNaN(minute) ? 0 : hour * 60 + minute
	};
}
const PEAK_WINDOWS = [[540, 720], [840, 1080]];
const WEEKDAYS = /* @__PURE__ */ new Set([
	"Mon",
	"Tue",
	"Wed",
	"Thu",
	"Fri"
]);
/**
* Which phase the Beijing clock is in. Peak is weekday mornings and
* afternoons only — the 12:00–14:00 lunch break, evenings, and weekends all
* bill at the half rate ("其余为空闲时段", official footnote).
*/
function deepseekBillingPhase(now = /* @__PURE__ */ new Date()) {
	const { weekdayShort, minutes } = beijingParts(now);
	if (!WEEKDAYS.has(weekdayShort)) return "off-peak";
	return PEAK_WINDOWS.some(([start, end]) => minutes >= start && minutes < end) ? "peak" : "off-peak";
}
/** Beijing wall clock as `HH:MM 周X` for display lines. */
function beijingClock(now = /* @__PURE__ */ new Date()) {
	const { weekdayShort, minutes } = beijingParts(now);
	return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")} 周${{
		Mon: "一",
		Tue: "二",
		Wed: "三",
		Thu: "四",
		Fri: "五",
		Sat: "六",
		Sun: "日"
	}[weekdayShort] ?? weekdayShort}`;
}
/**
* The model-facing prompt section: the rule, the current phase, and the
* scheduling nudge — cheap tokens that save real money on batch work.
*/
function pricingPromptLine(now = /* @__PURE__ */ new Date()) {
	return "DeepSeek 官方 API 分两档计价：高峰时段为北京时间周一至周五 9:00–12:00 与 14:00–18:00，其余时间（午休、晚间、周末）为空闲时段，价格是高峰的一半。" + (deepseekBillingPhase(now) === "peak" ? `现在是高峰时段（北京时间 ${beijingClock(now)}）——计费为空闲的两倍。` : `现在是空闲时段（北京时间 ${beijingClock(now)}）——计费为高峰的一半。`) + "当用户关心成本，或安排可延迟的批量任务（大规模重写、批量抓取、夜间跑数）时，优先把重活排进空闲时段（北京时间 18:00 后或周末）执行。";
}
/** One human-facing line for the first-contact guide. */
function pricingHumanLine(now = /* @__PURE__ */ new Date()) {
	return `- 计费：DeepSeek API 分高峰/空闲两档，空闲半价（高峰=北京时间工作日 9:00–12:00、14:00–18:00）。当前是**${deepseekBillingPhase(now) === "peak" ? "高峰（双倍计费）" : "空闲（半价）"}**时段（北京时间 ${beijingClock(now)}）——批量重活可留到晚间/周末跑。`;
}
//#endregion
//#region lib/types/balance.js
/**
* DeepSeek open-platform balance query (the `/balance` command's guts).
*
* Endpoint: `GET https://api.deepseek.com/user/balance`, Bearer-authed with
* the SAME key the harness bills through (`DEEPSEEK_API_KEY` in the deploy
* environment). Verified live 2026-09-09: the payload carries
* `is_available` plus `balance_infos[]` of {currency, total_balance,
* granted_balance, topped_up_balance}, all string-typed decimals.
*
* The reply always states the query moment and the live peak/off-peak
* phase — a balance number without "when" is how stale-number accidents
* happen (行情必须实测).
* @module dsh-lark-bridge/balance
*/
const BALANCE_URL = "https://api.deepseek.com/user/balance";
/** Query the platform balance with one API key. Throws on HTTP/shape errors. */
async function fetchDeepseekBalance(apiKey, fetchImpl = fetch) {
	const res = await fetchImpl(BALANCE_URL, { headers: { Authorization: `Bearer ${apiKey}` } });
	if (res.status !== 200) throw new Error(`HTTP ${res.status}${res.status === 401 ? "（key 无效或已过期）" : ""}`);
	const data = await res.json();
	const balances = (Array.isArray(data.balance_infos) ? data.balance_infos : []).filter((info) => typeof info.currency === "string").map((info) => ({
		currency: info.currency,
		total: info.total_balance ?? "?",
		granted: info.granted_balance ?? "?",
		toppedUp: info.topped_up_balance ?? "?"
	}));
	if (balances.length === 0) throw new Error("响应里没有余额条目");
	return {
		available: data.is_available === true,
		balances
	};
}
/**
* The chat reply: one line per currency (only non-zero buckets get the
* breakdown; a drained key shows the 0.00 instead of hiding behind it),
* service availability, the live billing phase, and the query moment.
*/
function formatBalanceReply(result, now = /* @__PURE__ */ new Date()) {
	const stamp = new Intl.DateTimeFormat("zh-CN", {
		timeZone: "Asia/Shanghai",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		hour12: false
	}).format(now);
	const rows = result.balances.map((balance) => {
		if (balance.granted !== "0.00" && balance.granted !== "0") return `- ${balance.currency}：**${balance.total}**（赠送 ${balance.granted} + 充值 ${balance.toppedUp}）`;
		return `- ${balance.currency}：**${balance.total}**`;
	});
	return [
		`**DeepSeek 余额**（查询于北京时间 ${stamp} · 服务${result.available ? "✅ 可用" : "⛔ 平台标记不可用"}）`,
		...rows,
		"",
		pricingHumanLine(now)
	].join("\n");
}
//#endregion
//#region lib/types/user-guide.js
/**
* The user-facing guide (the `/manual` command's content).
*
* Written for the human in the chat, not the operator: what the bot is, how
* to talk to it, every command with one example line, and the fleet/account/
* billing facts that prevent support questions. Single source for the chat
* surface; `docs/用户手册.md` mirrors it for repo readers.
* @module dsh-lark-bridge/user-guide
*/
const USER_GUIDE = `**使用说明**

**一、这是什么**
我是跑在 DeepSeek Harness 上的编码智能体，通过本桥接进飞书。同一个飞书应用背后是 web + desktop 双端舰队——**同一时刻只有活跃端回复**（防双回复），另一端待命。待命端收到 \`/help\`、\`/bot devices\` 这类只读排障命令时会回一句告诉你活跃端是谁，其它消息仍由活跃端应答。

**二、日常怎么用**
- 直接说话就是派活：「帮我看看 X 项目」「跑一下测试」「把这个报告改成英文」。
- 文件、图片直接拖进聊天：发来的文件自动落到工作区；让我发文件给你，我会用 send_file。
- 长任务会先回一句「收到」，过程有思考过程卡片（工具结果只显示头几行，完整内容在会话记录里）；每轮结束会有一句「✅ 本轮完成 · N 次工具调用 · 用时 M」；想中途喊停发 \`/stop\`。
- 长任务跑到一半想改方向，直接再发一条消息：可能排到这一轮之后处理，也可能在下一步就生效（看部署设置 \`busyPolicy\`）；想整轮放弃发 \`/stop\`。
- 我会主动用 feishu_notify 报里程碑和定时任务结果，不用盯屏。
- 网页端：\`http://127.0.0.1:18787\`（开机自启；跑的是和飞书端同一套会话库）。启动 token 每次重启都换，浏览器没 cookie 时裸开会 401——先打开启动日志里 \`dsh web: http://127.0.0.1:18787/?token=…\` 那行一次（会种下长效 cookie），之后裸地址和仓库 \`bin/open-dsh-web.cmd\` 都能直达。

**三、命令速查**
会话控制：\`/stop\` 停止当前任务 · \`/preset\` 切模式（标准/代码/极简/创造） · \`/plan\` 计划模式 · \`/compact\` 压缩历史 · \`/clear\` 清上下文 · \`/new\` 新会话 · \`/resume\` 切回历史会话（不带参数看列表） · \`/panel\` 把子代理面板重新发到最下面
观测：\`/context\` token 压力 · \`/audit\` 操作审计 · \`/jobs\` 后台任务 · \`/sessions\` 会话历史
定时任务：\`/schedules\` 列任务（规则·下次触发·上次投递） · \`/schedules 1\` 看详情 · \`/schedules run 1\` 立刻跑一次 · \`/schedules edit 1 <新内容>\` 改内容 · \`/schedules rename 1 <新名字>\` 改名 · \`/schedules history 1\` 投递记录 · \`/schedules delete 1\` 删除。定时器触发时会先发一行「⏰ 定时任务「名字」· 规则」，任务内容再进来。
配置：\`/model\` 看换默认模型（只影响新会话） · \`/think\` 看换本会话思考强度（下一步即生效，\`/think reset\` 回默认） · \`/tools\` 看能力全景/禁用/恢复工具 · \`/permission <模式>\` 权限（⚠️ 不带参数只显示状态，不是菜单） · \`/config\` 桥配置 · \`/skills\` 技能清单 · \`/ws\` 工作区 · \`/plugins\` 插件
反馈：\`/feedback\` · \`/help\` 命令列表 · \`/manual\` 本说明

**四、钱袋（DeepSeek 计费）**
- \`/balance\` 查余额（含查询时刻和当前峰/谷档）。
- 高峰=北京时间周一至五 9:00–12:00、14:00–18:00，价格翻倍；其余（午休、晚间、周末）半价。批量重活我会优先排进谷价时段。

**五、换飞书账号（两步）**
1. 发 \`/bot account\` → 弹出账号库卡片 → 点目标账号的「✅使用」。
2. 生效：本端发 \`/restart\`；desktop 端重启 DSH Desktop。
存新账号：\`/bot account save <名字>\`；忘了谁在库里：直接发 \`/bot account\` 看卡片。

**六、设备舰队（多机/多端）**
- \`/bot devices\` 全家福：哪台在线、谁是活跃端、云端台账。
- \`/bot activate\` 让**本端**接管应答（原活跃端自动退避）；\`/bot retire\` 本端退位。
- 换机迁移：旧机 \`/bot export include-secrets --to-feishu\` → 新机 \`/bot import --from-feishu apply\` → 旧机 \`/bot retire\`，零拷贝。
- \`/bot name <名字>\` 给设备起可读名；\`/bot peers\` 看在线对端。

**七、故障排查**
- 发消息没反应：先 \`/bot devices\` 看活跃端在不在；活跃端掉线会自动改选，等 3 分钟或手动 \`/bot activate\`。
- 回「活跃端是 XX，本端已退避」：正常，说明另一端在管事；想换到本机就 \`/bot activate\`。
- 命令面板（输入框点 /）和实际不符：面板由活跃端维护，让活跃端重进一次会话即可重同步。
- 卡在等确认：看有没有带按钮的卡片没点；文字列的选项不是菜单，直接发对应命令。
- desktop 端让你手输模型 key：说明共享铺设缺失或 key 轮换了——告诉我重铺一次即可，铺完永久生效。

**八、权限提醒**
当前部署若是 danger-full-access（全自动）：命令直接执行不弹卡，我和你拥有同等文件权限——只在信任的环境这么开。
`;
/**
* The harness home the record lives in: `DSH_HOME` when set, else `~/.dsh`.
* Local on purpose — the notice serves the machine whose process restarted.
* @param home - override for tests.
* @returns the directory path (not created here).
*/
function restartNoticeHome(home) {
	return home ?? process.env.DSH_HOME ?? path.join(process.env.HOME ?? homedir(), ".dsh");
}
/**
* Path of the pending-restart record.
* @param home - override for tests.
* @returns the record file path.
*/
function restartNoticePath(home) {
	return path.join(restartNoticeHome(home), ".restart-notice.json");
}
/**
* Record one restart request. Best effort: a restart must never be blocked by
* a failed bookkeeping write.
* @param chatId - the chat to notify on the next boot.
* @param home - override for tests.
* @returns true when the record was written.
*/
function writeRestartRequest(chatId, home) {
	try {
		const file = restartNoticePath(home);
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(file, JSON.stringify({
			chatId,
			requestedAt: Date.now()
		}), "utf8");
		return true;
	} catch {
		return false;
	}
}
/**
* Read the record, dropping one that outlived its TTL (an old restart is old
* news — this also covers a restart that never came back).
* @param home - override for tests.
* @param now - clock override for tests.
* @returns the request, or null when none is pending.
*/
function readRestartRequest(home, now = Date.now()) {
	let raw;
	try {
		raw = readFileSync(restartNoticePath(home), "utf8");
	} catch {
		return null;
	}
	try {
		const value = JSON.parse(raw);
		if (typeof value.chatId !== "string" || value.chatId === "" || typeof value.requestedAt !== "number") {
			rmSync(restartNoticePath(home), { force: true });
			return null;
		}
		const request = {
			chatId: value.chatId,
			requestedAt: value.requestedAt
		};
		const age = now - request.requestedAt;
		if (age > 9e5 || age < -6e4) {
			rmSync(restartNoticePath(home), { force: true });
			return null;
		}
		return request;
	} catch {
		rmSync(restartNoticePath(home), { force: true });
		return null;
	}
}
/**
* Drop the pending record once its notice has been delivered.
* @param home - override for tests.
*/
function clearRestartRequest(home) {
	rmSync(restartNoticePath(home), { force: true });
}
/**
* The restored line: when the service came back and how long it was away.
* @param request - the pending request.
* @param now - delivery time, milliseconds.
* @returns markdown for the chat.
*/
function restartNoticeLine(request, now = Date.now()) {
	const at = new Date(now).toLocaleTimeString("zh-CN", { hour12: false });
	const seconds = Math.max(0, Math.round((now - request.requestedAt) / 1e3));
	return `✅ 重启完成：服务已于 ${at} 恢复，本次重启共约 ${seconds >= 60 ? `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒` : `${seconds} 秒`}（自 /restart 起算）。`;
}
/**
* Deliver the pending notice once, if any: reads, sends, clears.
* @param port - the channel's outbound surface.
* @param report - operator log for a failed delivery (the record is kept for retry).
* @param options - home/time overrides for tests.
* @returns 'sent' when this call delivered it, 'none' without a record, 'retry' on a failed send.
*/
async function deliverRestartNotice(port, report, options = {}) {
	const request = readRestartRequest(options.home, options.now ?? Date.now());
	if (request === null) return "none";
	try {
		await port.send(request.chatId, { markdown: restartNoticeLine(request, options.now ?? Date.now()) });
	} catch (error) {
		report(`dsh-lark-bridge: restart notice delivery failed, will retry: ${error instanceof Error ? error.message : String(error)}`);
		return "retry";
	}
	clearRestartRequest(options.home);
	return "sent";
}
/**
* Boot-side delivery loop: the transport is usually still connecting right
* after a restart, so attempts repeat until the notice is delivered, the
* attempts run out, or the record goes stale. The timer is unref'd — it must
* never hold the process open on its own.
* @param port - the channel's outbound surface.
* @param report - operator log sink.
* @param options - home/interval/attempt overrides for tests.
* @returns a stopper that cancels the loop.
*/
function scheduleRestartNotice(port, report, options = {}) {
	const intervalMs = options.intervalMs ?? 15e3;
	const maxAttempts = options.maxAttempts ?? 20;
	let attempts = 0;
	let stopped = false;
	let inFlight = false;
	let timer;
	const stop = () => {
		stopped = true;
		if (timer !== void 0) clearInterval(timer);
	};
	const tick = () => {
		if (stopped || inFlight) return;
		inFlight = true;
		attempts += 1;
		deliverRestartNotice(port, report, options.home === void 0 ? {} : { home: options.home }).then((result) => {
			inFlight = false;
			if (result === "retry" && attempts < maxAttempts) return;
			stop();
		}, () => {
			inFlight = false;
			stop();
		});
	};
	timer = setInterval(tick, intervalMs);
	timer.unref?.();
	tick();
	return stop;
}
//#endregion
//#region lib/types/notices.js
/**
* Low-frequency session events rendered as one-off chat lines.
*
* The remaining events dsh logs that a chat user benefits from hearing are
* small and one-shot: a subagent child opening, a scheduled task being
* created or deleted, a DeepSeek search firing, and a model-call retry. Each
* maps to a single short line — no card, no state — so the chat stays a
* readable stream. `session/title` is deliberately NOT rendered: the Web UI
* uses it for its session list, and a messaging chat has no list surface.
* @module dsh-lark-bridge/notices
*/
/** ISO weekday numbers as the two-character labels a Chinese reader expects. */
const WEEKDAY_LABELS = [
	"一",
	"二",
	"三",
	"四",
	"五",
	"六",
	"日"
];
/**
* Render one interval in the unit a person would say it in.
*
* Seconds are the scheduler's unit and nobody's reading unit: `每 1800 秒`
* makes the reader divide, and the answer — 30 minutes — is exactly what they
* wanted. The remainder is kept only when it is not zero, so a clean hour does
* not read as `1 小时 0 分钟`.
* @param seconds - the fixed interval.
* @returns the phrase, or '' when the interval is missing or unusable.
*/
function intervalPhrase(seconds) {
	if (seconds === void 0 || !Number.isFinite(seconds) || seconds <= 0) return "";
	if (seconds < 60) return `${Math.round(seconds)} 秒`;
	if (seconds < 3600) return `${Math.round(seconds / 60)} 分钟`;
	if (seconds < 86400) {
		const hours = Math.floor(seconds / 3600);
		const minutes = Math.round(seconds % 3600 / 60);
		return minutes === 0 ? `${hours} 小时` : `${hours} 小时 ${minutes} 分钟`;
	}
	const days = Math.floor(seconds / 86400);
	const hours = Math.round(seconds % 86400 / 3600);
	return hours === 0 ? `${days} 天` : `${days} 天 ${hours} 小时`;
}
/**
* Render the recurring rule of one task as a phrase: `每 30 分钟`, `每天
* 09:00`, `每周一、三 09:00`, `cron <表达式>`, `定点 11-06 09:00`.
*
* This is the answer to "when does this thing run", which the bridge used to
* answer with the raw kind and a `undefined` interval for anything newer than
* the three historical kinds. A wall-clock rule is shown in its own zone's
* wall time — that is what the reader scheduled — and the zone is appended
* only when it differs from this machine's, so the common case stays short.
* @param view - the record fields to describe.
* @returns the phrase, or '' when the record states no rule at all.
*/
function scheduleRuleLabel(view) {
	switch (view.kind) {
		case "after": return "延时一次";
		case "at": return "定点一次";
		case "every": {
			const interval = intervalPhrase(view.everySeconds);
			return interval === "" ? "周期" : `每 ${interval}`;
		}
		case "daily": return view.time === void 0 ? "每天" : `每天 ${view.time.slice(0, 5)}`;
		case "weekly": {
			const days = (view.weekdays ?? []).map((day) => WEEKDAY_LABELS[day - 1] ?? String(day)).join("、");
			const at = view.time === void 0 ? "" : ` ${view.time.slice(0, 5)}`;
			return days === "" ? `每周${at}` : `每周${days}${at}`;
		}
		case "cron": return view.expression === void 0 ? "cron" : `cron \`${view.expression}\``;
		default: return "";
	}
}
/**
* The name to show for one task: its own title, else the prompt's first line.
*
* A title is required by the host's current `schedule_create`, so a task the
* model made has one. Records written before titles existed, and every
* historical `schedule/change` create, do not — and a list that shows nothing
* but a 120-character prompt excerpt is what made the old panel unreadable.
* @param view - the record.
* @param limit - code points kept from the prompt's first line.
* @returns the display name, or '' when the record is empty.
*/
function scheduleName(view, limit = 40) {
	const title = view.title?.trim();
	if (title !== void 0 && title !== "") return title;
	const prompt = (view.prompt ?? "").trim();
	if (prompt === "") return "";
	const firstLine = prompt.split("\n").map((line) => line.trim()).find((line) => line !== "") ?? "";
	return [...firstLine].length > limit ? `${[...firstLine].slice(0, limit).join("")}…` : firstLine;
}
/**
* Render one task's next target: `下次 09:57（还有 27 分钟）`.
*
* An instant is what the record stores; "how long from now" is what a reader
* decides with. Both, in that order, because the absolute one is what they
* compare against a clock and the relative one is what tells them whether to
* wait.
* @param view - the record, carrying `scheduledAt` when the host reported it.
* @param now - the reference instant.
* @returns the phrase, or '' when there is no target.
*/
function scheduleNextLabel(view, now) {
	const at = view.scheduledAt === void 0 ? NaN : Date.parse(view.scheduledAt);
	if (!Number.isFinite(at)) return "";
	const short = shortStamp(at, now);
	const gap = upcomingPhrase(at - now);
	return gap === "" ? `下次 ${short}` : `下次 ${short}（还有 ${gap}）`;
}
/** A schedule mutation line. `dispatch` renders through {@link scheduleDispatchLine}. */
function scheduleLine(notice) {
	switch (notice.operation) {
		case "create": {
			const rule = scheduleRuleLabel(notice);
			const name = scheduleName(notice);
			const subject = name === "" ? "定时任务" : `「${name}」`;
			return rule === "" ? `⏰ 已创建定时任务${subject}` : `⏰ 已创建定时任务${subject}：${rule}`;
		}
		case "delete": return "⏰ 定时任务已删除";
		case "dispatch": return;
	}
}
/**
* The line posted when a scheduled task actually fires.
*
* Delivery used to be silent: the host appends the prompt to the session as a
* user-role message, and the chat saw a block of instructions arrive from
* nobody. A reader could not tell "the agent decided to do this" from "a timer
* decided to do this", and the recurring tasks that fire every half hour read
* as the human repeatedly asking. One line names the task, its rule and its
* origin, which is the difference between a scheduled check and a stranger
* shouting into the conversation.
*
* It stays one line on purpose: the task's own output follows immediately, and
* a card here would push that output off the screen for no new information.
* @param view - the task that fired.
* @returns the line.
*/
function scheduleDispatchLine(view) {
	const name = scheduleName(view);
	const rule = scheduleRuleLabel(view);
	const subject = name === "" ? "定时任务" : `定时任务「${name}」`;
	return rule === "" ? `⏰ ${subject} 触发` : `⏰ ${subject} · ${rule}`;
}
/** A DeepSeek search firing line. */
function webSearchLine() {
	return "🔍 正在搜索网络…";
}
/** A live subagent settlement line (`subagent/end`). */
function subagentEndLine(info) {
	return `${info.stopReason === "completed" ? "✅" : info.stopReason === "aborted" ? "⏹️" : info.stopReason === "error" ? "❌" : "⛔"} 子任务结束${info.stopReason === "max-tokens" ? "（达到 token 上限）" : info.stopReason === "error" ? "（失败）" : info.stopReason === "aborted" ? "（已中止）" : ""} [${info.id}]`;
}
/**
* The tail of a job's output, normalised for chat.
*
* The END of a run is where the answer lands — the head is usually setup noise
* and progress spam — so a long output is cut from the FRONT and says how much
* it dropped, rather than being truncated from the back into uselessness.
*/
function outputTail(output, limit = DEFAULT_LIMITS.jobTailChars) {
	if (output === void 0) return "";
	const trimmed = output.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
	if (trimmed === "") return "";
	if (trimmed.length <= limit) return trimmed;
	return `…（前 ${trimmed.length - limit} 字省略）\n${trimmed.slice(-limit)}`;
}
/**
* A background job's terminal line (from the registry's `settled` event).
*
* Naming only the command tells the reader nothing they did not already know
* when it started — the answer is the job's OUTPUT. The caller reads the
* retained tail off the ring and hands it in here.
*/
/**
* A one-line form of a job label. `tool-bash` labels carry the command line
* verbatim — often several lines — and a notice that opens with all of it
* buries the one line a reader needs.
*/
function labelLine(label, limit = 80) {
	const lines = label.split("\n").map((line) => line.trim()).filter((line) => line !== "");
	const first = lines[0] ?? "";
	if (first === "") return "";
	const chars = Array.from(first);
	const clipped = chars.length > limit ? chars.slice(0, limit).join("") : first;
	return lines.length > 1 || chars.length > limit ? `${clipped}…` : clipped;
}
/**
* How long the job ran, for the completion notice. The snapshot carries only
* `startedAt`, so the caller passes the milliseconds it measured at
* settlement — the one number a reader always wants and never had.
*/
function durationLine(durationMs) {
	if (durationMs === void 0 || !Number.isFinite(durationMs) || durationMs < 0) return "";
	const seconds = Math.round(durationMs / 1e3);
	if (seconds < 60) return `（耗时 ${seconds} 秒）`;
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `（耗时 ${minutes} 分 ${seconds % 60} 秒）`;
	return `（耗时 ${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分）`;
}
function jobDoneLine(job, tailChars = DEFAULT_LIMITS.jobTailChars) {
	const mark = job.status === "completed" ? "✅" : job.status === "killed" ? "⏹️" : "❌";
	const detail = job.detail === void 0 || job.detail === "" ? "" : `（${job.detail}）`;
	const label = labelLine(job.label);
	const took = durationLine(job.durationMs);
	const head = `${mark} 后台任务完成：${label === "" ? job.kind : label}${detail}${took} [${job.id}]`;
	const tail = outputTail(job.output, tailChars);
	return tail === "" ? head : `${head}\n\`\`\`\n${tail}\n\`\`\``;
}
/**
* A model-call retry line. Transient upstream failures self-heal through the
* retry policy in the vast majority of cases — announcing the first retry
* only taught users to expect noise on every hiccup. The chat stays silent
* while retries are in flight (the turn either completes or ends with an
* error event either way); we speak up only at the LAST attempt, when the
* next failure would actually kill the turn — the moment a human may want
* to look at the route.
*/
function retryLine(retry) {
	if (retry.maxRetries === void 0 || retry.retry !== retry.maxRetries) return void 0;
	return `⚠️ 模型调用连续失败，正在进行最后一次重试（第 ${retry.retry}/${retry.maxRetries} 次）；若仍失败本轮将终止。`;
}
/** "2 条你的提问、3 条工具输出" — only the non-zero kinds, in a fixed order. */
function breakdownPhrase(breakdown) {
	if (breakdown === void 0) return "";
	const parts = [];
	if (breakdown.user > 0) parts.push(`${num(breakdown.user)} 条你的提问`);
	if (breakdown.assistant > 0) parts.push(`${num(breakdown.assistant)} 条我的回复`);
	if (breakdown.toolCall > 0) parts.push(`${num(breakdown.toolCall)} 条工具调用`);
	if (breakdown.toolResult > 0) parts.push(`${num(breakdown.toolResult)} 条工具输出`);
	if (breakdown.other > 0) parts.push(`${num(breakdown.other)} 条其它记录`);
	return parts.length === 0 ? "" : `（${parts.join("、")}）`;
}
/**
* 压缩提示的第二行：压完占了多少、还剩多少。
*
* 第一行说的是"释放了多少"，但那是个过程量——读者真正要判断的是"现在还能不能
* 继续干"。只报释放量会出现"释放了 48,810，但总量仍有 200,000"这种看了更慌的
* 情况；把当前占用与窗口一起给出，才有决策价值。
* @param usage - 压缩后的占用与窗口；`undefined` 时整行省略。
* @returns 以换行开头的一行，或空串。
*/
function usageLine(usage) {
	if (usage === void 0) return "";
	if (usage.window === void 0) return `\n压缩后占用约 ${num(usage.total)} tokens`;
	const left = Math.max(0, usage.window - usage.total);
	const percent = Math.round(left / usage.window * 100);
	return `\n压缩后占用约 ${num(usage.total)} / ${num(usage.window)}，还剩约 ${num(left)} 可用（${percent}%）`;
}
/**
* A compaction summary line: what replaced the old history, and at what cost.
*
* The summary text itself is deliberately NOT rendered. It is a model-written
* digest — often in English, always full of goal ids and paths — and pasting
* its first 200 characters made the notice read like a debug dump (the
* 2026-11-04 complaint). The chat only needs to know that history was folded,
* how much it was worth, and which kinds of records went into it.
*
* @param data - the `compaction/summary` payload.
* @param breakdown - what the shadowed seqs were, when the caller resolved them.
* @param usage - post-compaction occupancy and window, when the caller measured it.
* @returns the markdown line for the chat.
*/
function compactionSummaryLine(data, breakdown, usage) {
	const count = data.shadowedSeqs?.length ?? 0;
	const detail = breakdownPhrase(breakdown);
	return `${count === 0 ? `📦 上下文压缩完成：释放约 ${num(data.shadowedTokenCount)} tokens` : `📦 上下文压缩完成：${num(count)} 条较早消息${detail}已换成摘要，释放约 ${num(data.shadowedTokenCount)} tokens`}${usageLine(usage)}`;
}
/**
* A prune line: old history was trimmed without a model call.
* @param data - the `compaction/prune` payload.
* @param breakdown - what the shadowed seqs were, when the caller resolved them.
* @param usage - post-prune occupancy and window, when the caller measured it.
* @returns the markdown line for the chat.
*/
function compactionPruneLine(data, breakdown, usage) {
	return `${`🗑️ 已修剪 ${num(data.shadowedSeqs.length)} 条旧消息${breakdownPhrase(breakdown)}，释放约 ${num(data.shadowedTokenCount)} tokens`}${usageLine(usage)}`;
}
/** 千分位，中文数字习惯。 */
function num(value) {
	return value.toLocaleString("zh-CN");
}
/**
* 上下文占用的预警文案。
*
* 原来写的是「总量 X tokens / 会话表面 Y」——「会话表面」是宿主字段
* `surfaceTokens` 的直译，读者从中看不出它指的是"你俩聊过的内容"，更看不出
* 总量与它之间的差额是工具说明这类常驻开销。差额恰恰是关键：真正超线时，
* 压历史能降的是前半段，压不掉的是后半段。
*
* 差额曾被称为「固定开销」，这个说法是错的，2026-11-05 被当场问住：差额是
* 系统提示 + 工具定义，两者都会变——MCP 工具挂载/卸载、技能目录增减、
* goal 状态、工作目录都会改它，而且宿主是按字符估 token，不是精确分词。
* 现在如实说"不是固定值"，并列出会改变它的东西，免得读者以为桥在乱报数。
* @param data - 当前总量、其中的聊天内容、以及预警线。
* @returns 发到聊天里的那一段。
*/
function tokenPressureLine(data) {
	const other = data.total - data.surface;
	const head = `⚠️ 上下文偏重了：一共约 ${num(data.total)} token，其中聊天内容 ${num(data.surface)}`;
	const split = data.breakdown === void 0 ? "（系统提示 + 工具说明）" : `：系统提示约 ${num(data.breakdown.systemTokens)}、工具说明约 ${num(data.breakdown.toolsTokens)}`;
	return `${head}${other > 0 ? `，其余 ${num(other)} 是聊天之外的开销${split}。\n这部分不是固定值：挂载了哪些工具、有哪些技能可用、当前目标，都会改变它。
已超过 ${num(data.threshold)} 的建议压缩线。` : `\n已超过 ${num(data.threshold)} 的建议压缩线。`}${other > 0 ? "/compact 只压得动聊天内容；要降那一半，只能少挂工具（换极简模式、关掉不用的 MCP）。想看明细发 `/context`。" : "长任务建议先 `/compact` 压缩，或让 agent 收尾当前阶段。"}`;
}
/**
* `/context` 的回复：占用多少，以及占在哪。
*
* 一行总数对"要不要压缩"够用，对"压了有没有用"不够：一台挂满 MCP 的机器，
* 工具说明就能占掉小一半，这时压历史是白费力气。所以有分组就摊开说。
* @param data - 总量、聊天内容、可选的三段拆分，以及可选的逐工具占用。
* @returns 回复正文（markdown）。
*/
function contextPressureLine(data) {
	const rows = [`上下文占用：合计约 ${num(data.total)} token`];
	if (data.breakdown === void 0) rows.push(`· 其中聊天内容约 ${num(data.surface)}`);
	else {
		rows.push(`· 聊天内容约 ${num(data.breakdown.messageTokens)}`);
		rows.push(`· 系统提示约 ${num(data.breakdown.systemTokens)}`);
		rows.push(`· 工具说明约 ${num(data.breakdown.toolsTokens)}`);
	}
	if (data.toolCosts !== void 0 && data.toolCosts.length > 0) {
		if (data.breakdown === void 0) rows.push("· 工具明细：");
		rows.push(...toolCostRows(data.toolCosts, data.toolLimit ?? 8));
	}
	if (data.total > 6e5) rows.push("", "⚠️ 已经很重了：除了 `/compact`，更有效的是减负——换极简模式、或关掉不常用的 MCP 服务，工具说明这才降得下来。");
	else if (data.total > 12e4) rows.push("", "⚠️ 偏高，长任务建议先 `/compact` 压缩历史。");
	else if (data.total > 6e4) rows.push("", "📈 在长，超过 12 万后建议压缩。");
	return rows.join("\n");
}
/**
* 工具说明的明细：按占用降序列出，被截断时交代余量。
*
* 默认只列 top N 是有意的——`/context` 平时是给"关哪个"做决定的，不是把一百
* 多个工具全抄一遍。但余量必须显式给出，否则读者会以为明细之和就是总数；
* 再给一条"看全部"的出口，因为"到底装了些什么"是另一类问题（2026-11-05 追问）。
* @param costs - 已按占用降序排好的逐工具占用。
* @param limit - 最多列几个工具；`Infinity` 全列。
* @returns 缩进两格的明细行。
*/
function toolCostRows(costs, limit) {
	const shown = costs.slice(0, limit);
	const rest = costs.slice(limit);
	const rows = shown.map((cost) => `  · ${cost.name} 约 ${num(cost.tokens)}`);
	if (rest.length > 0) {
		const sum = rest.reduce((total, cost) => total + cost.tokens, 0);
		rows.push(`  · 其余 ${num(rest.length)} 个工具 约 ${num(sum)}`);
		rows.push(`  · 要看全部 ${num(costs.length)} 个：发 \`/context all\``);
	}
	return rows;
}
//#endregion
//#region lib/types/context-breakdown.js
/**
* 从宿主投影里读上下文的两类事实：三段拆分（聊天内容 / 系统提示 / 工具定义）
* 和模型窗口大小。
*
* 这是 `/context`、上下文预警和压缩提示共用的读数点：它们都要回答"占在哪、
* 还剩多少"，而投影的形状（`sessionProjections.stateOf(session, key)`）是宿主
* 实现细节，散在调用方里迟早会有一处忘记"没跑过的会话报零不是测量结果"。
*/
/** 读一个会话投影的原始 state；投影未组合或抛错时 `undefined`。 */
function projectionState(ctx, session, key) {
	try {
		return (ctx?.get("sessionProjections"))?.stateOf?.(session, key);
	} catch {
		return;
	}
}
/** 投影尚未折叠过任何请求时返回 `undefined`——零不是一次测量。 */
function readContextBreakdown(ctx, session) {
	const state = projectionState(ctx, session, "contextBreakdown");
	if (state?.breakdown !== void 0 && state.breakdown.toolsTokens > 0) return state.breakdown;
}
/**
* 模型这一路的上下文窗口有多大。
*
* 取自最近一条 `request/context` 记录的 `contextWindow`（token-meter 的
* `contextPressure` 投影）——它是宿主真正会拿去发请求的那个窗口，比按模型名
* 查表可靠：同一路由可以换适配器，窗口跟着适配器走。
* @returns 窗口大小；还没发过请求、或该路由没声明时 `undefined`。
*/
function readContextWindow(ctx, session) {
	const window = projectionState(ctx, session, "contextPressure")?.contextWindow;
	return typeof window === "number" && window > 0 ? window : void 0;
}
//#endregion
//#region lib/types/tool-costs.js
/**
* 把「工具说明」那一大块 token 拆到每个工具上。
*
* `contextBreakdown.toolsTokens` 是宿主按
* `ceil(JSON.stringify(header.tools).length / 4) + 4` 算出的整块数字，接口里
* 没有逐工具明细。但算它的原料——最近一条 `request/header` 事件里的
* `header.tools`——就躺在会话日志里，桥按同一公式拆一遍，各工具之和便与那块
* 总数对得上（差一个固定的 JSON 框架开销）。
*
* 这件事 `/context` 需要：只知道「工具说明 55,000」没法决定关哪个 MCP，
* 知道「其中 chrome 那个 12,000」才有可操作性。
*/
/** 宿主估算文本密度的固定启发式：4 字符 1 token（`dsh-token-meter`）。 */
const CHARS_PER_TOKEN = 4;
function nameOf(tool) {
	const name = tool?.name;
	return typeof name === "string" && name !== "" ? name : "(未命名工具)";
}
/**
* 读最近一条请求头里的工具定义，按占用降序返回。
*
* 从日志尾部往前找：请求头只在变化时落盘，所以最近一条就是当前生效的那份；
* 工具一直没变时它会离尾部很远，因此不设扫描上限——一次纯内存遍历，
* 比"扫到一半放弃、报个偏小的数"诚实。
* @param session - 要回放的会话。
* @returns 逐工具占用；会话还没有任何请求头时 `undefined`（不是空数组：
*   「没跑过」和「一个工具都没挂」是两件事）。
*/
function readToolCosts(session) {
	for (let seq = session.seq - 1; seq >= 0; seq -= 1) {
		const event = session.eventAt(seq);
		if (event?.type !== "request/header") continue;
		const tools = event.data?.header?.tools;
		if (!Array.isArray(tools) || tools.length === 0) return [];
		return tools.map((tool) => ({
			name: nameOf(tool),
			tokens: Math.ceil(JSON.stringify(tool).length / CHARS_PER_TOKEN)
		})).sort((a, b) => b.tokens - a.tokens);
	}
}
//#endregion
//#region lib/types/think.js
/**
* Per-session reasoning effort: `/think`.
*
* The effort a turn runs at is not something the bridge can set on the agent.
* The loop resolves it as `options.reasoningEffort ?? persisted header`, and
* the options come from the deployment's default at creation time — so
* rewriting that default, which is all `/model` can do, reaches the NEXT
* session and leaves every running one where it was. A chat needs two things a
* command can give it: a way to READ what the next request will actually send,
* and a way to CHANGE it without opening a new session.
*
* The change rides the host's own `agent/request` waterfall — the same seam the
* web UI's model picker uses (`installModelSelection`): the resolved envelope
* is rewritten on its way to the adapter, so a switch lands on the next step
* rather than the next session. The choice is recorded as a durable
* `model/selection` event, the exact event shape that surface writes, so a
* resumed session and a web-UI client read the same fact instead of two.
* @module dsh-lark-bridge/think
*/
/**
* Levels offered when no adapter publishes its own.
*
* These are the levels the DeepSeek adapters ship (off/low/high/max). The list
* is a fallback, not the truth: a route that describes itself wins, because
* offering a level the provider rejects turns a settings command into a failed
* turn.
*/
const FALLBACK_EFFORTS = [
	"off",
	"low",
	"high",
	"max"
];
/**
* Parse one `/think` line.
* @param line - the trimmed command line, leading slash included.
* @returns what the line asked for; an empty argument means "show".
*/
function parseThinkLine(line) {
	const arg = (new RegExp(`^/think(?:\\s+(.*))?$`, "i").exec(line.trim())?.[1] ?? "").trim().toLowerCase();
	if (arg === "") return { kind: "show" };
	if (arg === "reset" || arg === "default" || arg === "auto") return { kind: "reset" };
	return {
		kind: "set",
		effort: arg
	};
}
/**
* The printable name of an effort value, wherever it came from.
*
* Not every source hands back a string. A selection the user saved is one, but
* the effort the host records in `requestHeader().config` is a `ReasoningEffortId`
* — a branded **object** around the id — so interpolating it straight into a
* template string printed `[object Object]` as the session's current level
* (2026-11-11, operator report). Unwrap it; anything genuinely unrecognisable
* reads as "not set" rather than as a broken line.
* @param value - an effort id, a branded effort id, or nothing.
* @returns the id as text, or undefined.
*/
function effortName(value) {
	if (typeof value === "string") return value === "" ? void 0 : value;
	if (typeof value !== "object" || value === null) return void 0;
	const record = value;
	for (const candidate of [
		record.id,
		record.name,
		record.value,
		record.effort
	]) if (typeof candidate === "string" && candidate !== "") return candidate;
}
/**
* Read the last model selection one session recorded.
*
* The scan is a plain array walk — the host serves `eventAt` straight out of
* the loaded log — so it costs nothing measurable on the path that opens a
* session, and it keeps the choice in the session instead of in a second store
* that could drift from it.
* @param session - the session whose log to scan.
* @returns the newest recorded selection, or undefined when none exists.
*/
function lastSelection(session) {
	let found;
	for (let seq = 0; seq < session.seq; seq++) {
		const event = session.eventAt(seq);
		if (event?.type !== "model/selection") continue;
		const data = event.data;
		if (data !== void 0 && typeof data === "object") found = data;
	}
	return found;
}
/**
* Resolve the levels one route accepts.
* @param llm - the llm runtime, when composed.
* @param provider - the route's provider.
* @param model - the route's model.
* @returns the adapter's own list when it has one, the fallback otherwise.
*/
async function effortCatalog(llm, provider, model) {
	if (llm !== void 0 && provider !== void 0 && provider !== "" && model !== void 0 && model !== "") try {
		const reasoning = (await llm.resolveModelInfo(provider, model)).reasoning;
		if (reasoning !== void 0 && reasoning.efforts.length > 0) return {
			levels: reasoning.efforts.map((effort) => ({
				id: effort.id,
				...effort.name === void 0 ? {} : { name: effort.name }
			})),
			...reasoning.defaultEffort === void 0 ? {} : { defaultEffort: reasoning.defaultEffort },
			source: "adapter"
		};
	} catch {}
	return {
		levels: FALLBACK_EFFORTS.map((id) => ({ id })),
		source: "fallback"
	};
}
/**
* The selection as it goes into the session log.
*
* `EFFORT_OFF` never reaches disk as a value: the log entry drops the field
* entirely, so the host reads "unspecified" and sends no reasoning parameter.
* A selection without an effort is a real state the host models (it is how an
* adapter-defaulted effort is forgotten rather than pinned), so this is not a
* trick — it is the supported way to say "do not pick a level".
* @param selection - the choice held in memory.
* @returns the shape to append.
*/
function durableSelection(selection) {
	if (selection.reasoningEffort !== "off") return selection;
	const { reasoningEffort: _dropped, ...rest } = selection;
	return rest;
}
/**
* The live per-session effort choices, and the route hook that applies them.
*
* One instance serves the whole bridge: every agent's `setup` installs a hook
* that reads this table by session id, so a choice made in a chat applies to
* that chat's agent and to no other.
*/
var EffortOverrides = class {
	/**
	* What each session asked to run as: the route it wants, its effort, or both.
	*
	* Storing the whole selection rather than just the effort is what lets a
	* switch reach the CURRENT session: the deployment's default is written into
	* the agent at creation, and a home-patch overlay refuses to be rewritten at
	* runtime, so saveSelection alone only ever reaches the next session.
	*/
	bySession = /* @__PURE__ */ new Map();
	/**
	* @param _ctx - 保留的桥上下文。
	*
	* 档位能力校验（原来在 `agent/request` 瀑布里做，问 `llm.resolveModelInfo`
	* 这个模型认不认当前档位）随瀑布一起从这里撤掉了：那一步现在禁止改动任何
	* 请求字段。校验改由命令层在切换前完成（`runThinkCommand` 已经比对 catalog），
	* 这里留一个可选参数只是为了不牵动十几处调用点。
	*/
	constructor(_ctx) {}
	/**
	* The override in force for one session.
	* @param sessionId - the session to look up.
	* @returns the chosen selection, or undefined when the session follows the default.
	*/
	get(sessionId) {
		return this.bySession.get(sessionId);
	}
	/**
	* Re-read one session's choice from its own log.
	*
	* Called when an agent is composed: a resumed session must come back at the
	* effort its human chose, not at the deployment default.
	* @param session - the session being opened.
	*/
	restore(session) {
		const recorded = lastSelection(session);
		if (recorded === void 0) return;
		this.bySession.set(session.id, recorded);
		if (recorded.reasoningEffort === "off") session.append?.("model/selection", durableSelection(recorded));
	}
	/**
	* Drop one session's override entirely, returning it to the deployment default.
	*
	* Distinct from recording a selection with no effort: that keeps a route
	* override in place, while a reset means 'nothing of mine applies here' —
	* both the route and the effort go back to the deployment's choice.
	* @param session - the session being reset.
	*/
	clear(session) {
		this.bySession.delete(session.id);
	}
	/**
	* Record one session's choice, durably when the host can append.
	*
	* `EFFORT_OFF` is stored in memory as the literal `'off'` — that is what
	* `/think` prints back and what tells "the human asked for no thinking" apart
	* from "nobody chose anything". What reaches the session log omits the field:
	* the host then reads the selection as "unspecified" at step preparation and
	* leaves the request without a reasoning field, which is the only encoding of
	* "off" that survives the loop's consistency check. See {@link EFFORT_OFF}.
	* @param session - the session the choice belongs to.
	* @param selection - the provider/model it applies to, plus the effort
	*   (`undefined` clears the override and returns the session to the default).
	*/
	set(session, selection) {
		this.bySession.set(session.id, selection);
		session.append?.("model/selection", durableSelection(selection));
	}
	/**
	* Change only the effort of the route a session already runs.
	*
	* 给「换模型但不动档位」「只调档位不换模型」这类操作共用：路由保持不变，
	* 只替换 `reasoningEffort`，落的仍是同一条 `model/selection` 事件——历史和
	* `/think` 完全一致，resume 时一条扫描就读回来了。
	* @param session - the session being changed.
	* @param selection - the route it runs, and the effort to send with it.
	*/
	setEffort(session, selection) {
		const previous = this.bySession.get(session.id);
		const provider = selection.provider ?? previous?.provider;
		const model = selection.model ?? previous?.model;
		this.set(session, {
			...provider === void 0 ? {} : { provider },
			...model === void 0 ? {} : { model },
			...selection.reasoningEffort === void 0 ? {} : { reasoningEffort: selection.reasoningEffort }
		});
	}
	/**
	* Install the route override on one agent's scope.
	*
	* **只覆盖路由，绝不改 `reasoningEffort`。**
	*
	* 宿主 0.2.2 起在每一步准备阶段用 `agent.model.current()` 固定一次
	* `selection`，随后硬校验 `agent/request` 瀑布的返回值必须与它逐字段相等
	* （loop 的 `… after step preparation fixed …; use agent.model.select()
	* before step preparation`）。所以任何在瀑布里改 effort 的写法都会让整轮
	* 变成 `UNKNOWN` —— 2026-11-11 用户点「关闭思考」就是这么炸的。
	*
	* effort 现在完全通过落盘的 `model/selection` 事件生效（`set()` 会写），
	* 宿主下一步准备阶段自己就读到了。这里剩下的路由覆盖与那条事件同源，
	* 所以返回的值恒等于准备阶段固定下来的值，不会被判为不一致。
	* @param agentCtx - the agent's scoped context.
	* @param sessionId - the session this agent drives.
	*/
	install(agentCtx, sessionId) {
		const override = async (_payload, next) => {
			const resolved = await next();
			const wanted = this.bySession.get(sessionId);
			if (wanted === void 0) return resolved;
			return {
				...resolved,
				provider: wanted.provider ?? resolved.provider,
				model: wanted.model ?? resolved.model
			};
		};
		agentCtx.on("agent/request", override);
	}
};
/** Render the levels one catalog offers, in the order the adapter gave them. */
function levelList(catalog) {
	return catalog.levels.map((level) => `\`${level.id}\``).join(" · ");
}
/**
* Handle `/think [level|reset]`: show or change this session's reasoning effort.
* @param line - the trimmed command line.
* @param agent - the chat's agent (owns the session being changed).
* @param overrides - the live override table, when the bridge wired one.
* @param llm - the llm runtime, when composed (for the route's own levels).
* @param defaultModel - the deployment default, for the "follow the default" line.
* @returns the reply for the chat.
*/
async function runThinkCommand(line, agent, overrides, llm, defaultModel) {
	if (overrides === void 0) return {
		reply: "⚠️ 本部署没有启用思考强度控制，`/think` 不可用。",
		resolved: false
	};
	const session = agent.session;
	const intent = parseThinkLine(line);
	const header = session.requestHeader?.()?.config;
	const configured = defaultModel?.currentSelection();
	const provider = header?.provider ?? configured?.provider;
	const model = header?.model ?? configured?.model;
	const catalog = await effortCatalog(llm, provider, model);
	const current = overrides.get(session.id);
	if (intent.kind === "show") {
		const effective = effortName(current) ?? effortName(header?.reasoningEffort);
		const recorded = effortName(header?.reasoningEffort);
		const origin = current !== void 0 ? "本会话设置" : recorded === void 0 ? "未显式设置，由模型决定" : "上一次请求实际使用";
		const fallback = effortName(configured?.reasoningEffort);
		return {
			reply: [
				"**思考强度**（本会话）",
				`当前：${effective === void 0 ? "未设置" : `\`${effective}\``}（${origin}）`,
				`可选：${levelList(catalog)}${catalog.source === "fallback" ? "（模型未声明，按 DeepSeek 通用档位）" : ""}`,
				`部署默认：${fallback === void 0 ? "未设置" : `\`${fallback}\``}`,
				"",
				`切换：\`/${THINK_COMMAND} <档位>\` · 回到默认：\`/${THINK_COMMAND} reset\``,
				"改动对下一步请求即生效，不用 `/new`。"
			].join("\n"),
			resolved: true
		};
	}
	const route = {
		provider,
		model
	};
	if (route.provider === void 0 || route.provider === "" || route.model === void 0 || route.model === "") return {
		reply: "⚠️ 还不知道本会话用哪个模型，等这轮请求跑完再试 `/think`。",
		resolved: false
	};
	if (intent.kind === "reset") {
		overrides.clear(session);
		const back = effortName(configured?.reasoningEffort);
		return {
			reply: `✅ 已回到部署默认${back === void 0 ? "（未设置，由模型决定）" : `（\`${back}\`）`}，下一步请求生效。`,
			resolved: true
		};
	}
	if (!catalog.levels.some((level) => level.id === intent.effort)) return {
		reply: `⚠️ 没有 \`${intent.effort}\` 这一档。\n可选：${levelList(catalog)}`,
		resolved: false
	};
	overrides.set(session, {
		provider: route.provider,
		model: route.model,
		reasoningEffort: intent.effort
	});
	return {
		reply: `✅ 思考强度已设为 \`${intent.effort}\`，下一步请求即生效（不用 \`/new\`）。回到默认：\`/${THINK_COMMAND} reset\`。`,
		resolved: true
	};
}
/** How long a single provider may take before it is written off. */
const PER_PROVIDER_TIMEOUT_MS = 4e3;
let cache;
/**
* Discover every model the host can route to.
*
* Providers are queried in parallel and settled independently: a provider whose
* discovery throws, times out, or returns nothing is dropped without affecting
* the rest.
* @param llm - the host llm runtime, when composed.
* @param now - current time, for the cache.
* @returns the flattened catalogue, empty when the host exposes no listing.
*/
async function discoverModels(llm, now = Date.now()) {
	if (llm?.listProviders === void 0 || llm.listModels === void 0) return [];
	let providers;
	try {
		providers = llm.listProviders();
	} catch {
		return [];
	}
	const entries = (await Promise.all(providers.map(async (provider) => {
		try {
			return (await withTimeout(llm.listModels(provider.id), PER_PROVIDER_TIMEOUT_MS)).map((model) => ({
				provider: model.provider === "" ? provider.id : model.provider,
				providerName: provider.name === "" ? provider.id : provider.name,
				id: model.id,
				name: model.name === "" ? model.id : model.name,
				...model.description === void 0 ? {} : { description: model.description }
			}));
		} catch {
			return [];
		}
	}))).flat();
	cache = {
		at: now,
		entries
	};
	return entries;
}
/**
* The catalogue most recently discovered, if it is still fresh.
*
* The numbered menu reads this rather than rediscovering: the list a reader is
* looking at is the list their number must resolve against.
* @param now - current time.
* @returns the cached entries, or undefined when none is fresh.
*/
function cachedModels(now = Date.now()) {
	if (cache === void 0) return void 0;
	return now - cache.at > 3e5 ? void 0 : cache.entries;
}
/**
* Resolve one 1-based menu number against the cached catalogue.
* @param index - the number the reader typed, 1-based.
* @returns the entry it names, or undefined when the number is out of range.
*/
function modelByNumber(index) {
	return cachedModels()?.[index - 1];
}
/**
* Render the catalogue as a numbered menu grouped by provider.
* @param entries - what discovery returned.
* @param current - the active `provider/model`, marked in the list.
* @param maxRows - how many models to list before truncating.
* @returns markdown for the chat.
*/
function formatModelCatalog(entries, current, maxRows = 40) {
	const shown = entries.slice(0, maxRows);
	const lines = [];
	let lastProvider = "";
	shown.forEach((entry, i) => {
		if (entry.provider !== lastProvider) {
			if (lines.length > 0) lines.push("");
			lines.push(`**${entry.providerName}**`);
			lastProvider = entry.provider;
		}
		const mark = `${entry.provider}/${entry.id}` === current ? " ← 当前" : "";
		lines.push(`${i + 1}. ${entry.name}${mark}`);
	});
	const hidden = entries.length - shown.length;
	const tail = hidden > 0 ? `\n\n… 还有 ${hidden} 个没列出` : "";
	return `**可用模型**（当前：\`${current}\`）\n\n${lines.join("\n")}${tail}\n\n切换：\`/model <编号>\` 或 \`/model <provider>/<model>\``;
}
/** Reject after `ms`, so a hung discovery cannot stall the command. */
function withTimeout(promise, ms) {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(/* @__PURE__ */ new Error(`timed out after ${ms}ms`)), ms);
		timer.unref?.();
		promise.then((value) => {
			clearTimeout(timer);
			resolve(value);
		}, (error) => {
			clearTimeout(timer);
			reject(error);
		});
	});
}
//#endregion
//#region lib/types/commands.js
/**
* Slash commands in a chat. A line beginning with `/` is a control, not a
* prompt: the host runs it WITHOUT a model turn, so routing it here is what
* keeps a `/clear` from reaching the model as prose for it to improvise on.
*
* Two commands are the channel's own rather than the host's. `/stop` cancels
* the running turn — cancellation is an agent method, not a registered command
* — and `/help` lists what this chat accepts, which no host command provides.
* @module dsh-lark-bridge/commands
*/
/** Cancel the running turn. Not a host command: cancellation is an agent method. */
const STOP_COMMAND = "stop";
/**
* Restart the host process from the chat. Only registered when the deployment
* configures {@link Config.restartCommand} — restarting a process is a
* deployment concern (systemd unit name, container runtime, process manager),
* so the bridge ships the command shape and the deployment supplies the how.
* The command runs detached after a short delay: the reply must reach the
* chat before the process that would send it goes away.
*/
const RESTART_COMMAND = "restart";
/**
* Fires the configured restart shell in a detached child that outlives this
* process, after a delay long enough for the command's reply to reach the
* chat. Exported for tests to stub.
*
* The delay is carried by the CHILD, not by a timer here: this process is
* about to be killed, so a `setTimeout` in it would die with the reply still
* in flight. That means each platform needs its own way to wait, and the one
* this used to hardcode — `/bin/sh -c 'sleep 2.5 && …'` — does not exist on
* Windows at all. `spawn('/bin/sh', …)` there fails with ENOENT before the
* command ever runs, so `/restart` could never work on Windows no matter what
* `restartCommand` was configured to. PowerShell is the Windows equivalent
* that is always present (5.1 ships with the OS), and `Start-Sleep` is its
* `sleep`.
*/
let scheduleRestart = (shell) => {
	import("node:child_process").then(({ spawn }) => {
		const windows = process.platform === "win32";
		spawn(windows ? "powershell.exe" : "/bin/sh", windows ? [
			"-NoProfile",
			"-NonInteractive",
			"-Command",
			`Start-Sleep -Milliseconds 2500; ${shell}`
		] : ["-c", `sleep 2.5 && ${shell}`], {
			detached: true,
			stdio: "ignore",
			windowsHide: windows
		}).unref();
	});
};
/**
* Records the chat that asked for a restart so the next boot can report when
* the service came back (src/restart-notice.ts). Exported for tests to stub.
*/
let recordRestartRequest = (chatId) => writeRestartRequest(chatId);
/** List what this chat accepts. Not a host command: the list is per surface. */
const HELP_COMMAND = "help";
/** Switch the agent's preset (standard / code / minimal / cordis). */
const PRESET_COMMAND = "preset";
/** List this chat's stored sessions. */
const SESSIONS_COMMAND = "sessions";
/**
* What THIS session is: identity, model route, size, where it lives.
*
* `sessions` (plural) lists the chat's history and `context` reports token
* pressure; neither answers "which session am I talking to right now, on what
* model, since when, and how big has it grown". Every one of those facts was
* already reachable through some other command or not at all, so a reader
* trying to explain unexpected behaviour — a wrong model answering, a stale
* context, a session that reset without warning — had to reconstruct it from
* several replies and timestamps. One command that states them together is
* the difference between diagnosing that in one glance and in ten messages.
*/
const SESSION_COMMAND = "session";
/**
* 切回本聊天的某个历史会话。
*
* `/sessions` 只能看、`/new` 只能往前走，两样都补不上「回到上周那个会话接着聊」
* 这个动作——那个动作以前只能靠重启后自动落到最近会话，或者根本做不到。
* 名字叫 resume 而不是 switch，是因为语义就是「重新打开一个已存的会话」：
* 会话本身不动，变的是这条对话指向谁。
*/
const RESUME_COMMAND = "resume";
/**
* 把子代理执行面板重新发到消息流底部。
*
* 面板是「就地更新」的一张卡，发出去之后位置就钉死了；长任务里后面的消息会
* 把它顶到很远的上方，得往上翻很久才看得见进度。飞书没有撤回接口，也没有
* 「把消息重新置底」的接口，所以唯一的办法是再发一张新的，把旧的冻结成快照。
* 名字取 panel 而不是 agents，因为读者要的是「那个面板」，不是「代理列表」。
*/
const PANEL_COMMAND = "panel";
/** 可操作的控制台卡片。 */
const CONSOLE_COMMAND = "console";
/** Query the DeepSeek platform balance the deployment bills through. */
const BALANCE_COMMAND = "balance";
/** The full user guide, in chat. */
const MANUAL_COMMAND = "manual";
/** View or toggle the chat's denied tools at runtime. */
const TOOLS_COMMAND = "tools";
/** List the chat's active schedules (reminders). */
const SCHEDULES_COMMAND = "schedules";
/** List this session's background jobs. */
const JOBS_COMMAND = "jobs";
/** Rate the chat's most recent assistant answer. */
const FEEDBACK_COMMAND = "feedback";
/** Show the session's current context pressure. */
const CONTEXT_COMMAND = "context";
/** Show the session's operation audit summary. */
const AUDIT_COMMAND = "audit";
/** List / inspect the workspace's discoverable skills. */
const SKILLS_COMMAND = "skills";
/** Show the chat bridge's live configuration. */
const CONFIG_COMMAND = "config";
/** View or switch the deployment's default model. */
const MODEL_COMMAND = "model";
/**
* View or change THIS session's reasoning effort.
*
* Lives beside `/model` because the two answer the same question at different
* scopes: `/model` moves the deployment default (new sessions), `/think` moves
* the session in front of you (next request). The implementation is in
* `src/think.ts`; the name lives here because this module is the single list
* every surface — `/help`, the panel, the docs gate — reads it from.
*/
const THINK_COMMAND = "think";
/** 一张回复最多列几个工作区／会话，多出来的只说数量。 */
const WS_ROWS_MAX = 20;
const SESSION_ROWS_MAX = 20;
/** List the deployed plugin tree with live status (the chat face of the web inventory). */
const PLUGINS_COMMAND = "plugins";
/** The session id prefix this channel owns. */
const SESSION_PREFIX$1 = "feishu-";
/** The four shipped preset ids, for the listing and for argument validation. */
const SHIPPED_PRESET_IDS = [
	"standard",
	"code",
	"minimal",
	"cordis"
];
/** Human names for the shipped presets, matching the deployment's preset.yml. */
const PRESET_NAMES = {
	standard: "标准模式",
	code: "PTC 模式",
	minimal: "极简模式",
	cordis: "创造模式"
};
/** Display names for presets not in the shipped set fall back to the id. */
function presetDisplayName(preset) {
	return preset.name ?? PRESET_NAMES[preset.id] ?? preset.id;
}
/** The cause recorded when a chat cancels its own turn. */
const CANCEL_CAUSE = "user";
/** Leading slash plus the command name, the only part this module parses. */
const COMMAND_LINE = /^\/([a-zA-Z][\w-]*)/;
/**
* The command one line names, if it names one.
* @param text - the message text exactly as received.
* @returns the lowercase name without its slash, or undefined for prose.
*/
function commandName(text) {
	return COMMAND_LINE.exec(text.trimStart())?.[1]?.toLowerCase();
}
/**
* Whether one inbound line addresses the channel as a command.
* @param text - the message text exactly as received.
* @returns whether it opens with a slash and names something.
*/
function isCommandLine(text) {
	return commandName(text) !== void 0;
}
/**
* Render the help listing for one agent's available commands.
* @param commands - the host command runtime, when composed.
* @param agent - the agent whose scope decides what is available.
* @returns the markdown listing.
*/
/**
* The `/help` listing, in the bridge's resolved language.
* @param commands - the host command runtime, when composed.
* @param agent - the agent whose scope decides what is available.
* @param locale - the resolved display language.
* @returns the markdown listing.
*/
function helpText(commands, agent, locale = "zh", config, feedback) {
	const own = [
		`\`/${STOP_COMMAND}\` — ${describeCommand(STOP_COMMAND, locale, "Stop the current task")}`,
		...config?.restartCommand ? [`\`/${RESTART_COMMAND}\` — ${describeCommand(RESTART_COMMAND, locale, "Restart the host process")}`] : [],
		`\`/new\` — ${describeCommand("new", locale, "Start a new session")}`,
		`\`/${RESUME_COMMAND}\` — ${describeCommand(RESUME_COMMAND, locale, "Switch to a stored session")}`,
		`\`/${PANEL_COMMAND}\` — ${describeCommand(PANEL_COMMAND, locale, "Repost the subagent panel")}`,
		`\`/${CONSOLE_COMMAND}\` — ${describeCommand(CONSOLE_COMMAND, locale, "Open the console card")}`,
		`\`/${PRESET_COMMAND}\` — ${describeCommand(PRESET_COMMAND, locale, "View or switch mode")}`,
		`\`/${SESSIONS_COMMAND}\` — ${describeCommand(SESSIONS_COMMAND, locale, "View session history")}`,
		`\`/${SESSION_COMMAND}\` — ${describeCommand(SESSION_COMMAND, locale, "Inspect the current session")}`,
		`\`/${TOOLS_COMMAND}\` — ${describeCommand(TOOLS_COMMAND, locale, "View, deny, or allow tools")}`,
		`\`/${SCHEDULES_COMMAND}\` — ${describeCommand(SCHEDULES_COMMAND, locale, "View scheduled reminders")}`,
		`\`/${JOBS_COMMAND}\` — ${describeCommand(JOBS_COMMAND, locale, "View background jobs")}`,
		`\`/${CONTEXT_COMMAND}\` — ${describeCommand(CONTEXT_COMMAND, locale, "View context pressure")}`,
		`\`/${SKILLS_COMMAND}\` — ${describeCommand(SKILLS_COMMAND, locale, "List / inspect discoverable skills")}`,
		`\`/${MODEL_COMMAND}\` — ${describeCommand(MODEL_COMMAND, locale, "View or switch the default model")}`,
		`\`/${THINK_COMMAND}\` — ${describeCommand(THINK_COMMAND, locale, "View or change this session’s reasoning effort")}`,
		`\`/bot\` — ${describeCommand("bot", locale, "Bridge dual-end status, settings, plugin sync")}`,
		`\`/${BALANCE_COMMAND}\` — ${describeCommand(BALANCE_COMMAND, locale, "DeepSeek API balance")}`,
		...feedback === void 0 ? [] : [`\`/${FEEDBACK_COMMAND}\` — ${describeCommand(FEEDBACK_COMMAND, locale, "Record feedback about this session")}`],
		`\`/${MANUAL_COMMAND}\` — ${describeCommand(MANUAL_COMMAND, locale, "The full user guide")}`,
		`\`/ws\` — ${describeCommand("ws", locale, "List registered workspaces")}`,
		`\`/${PLUGINS_COMMAND}\` — ${describeCommand(PLUGINS_COMMAND, locale, "List deployed plugins and status")}`,
		`\`/${AUDIT_COMMAND}\` — ${describeCommand(AUDIT_COMMAND, locale, "View operation audit")}`,
		`\`/${CONFIG_COMMAND}\` — ${describeCommand(CONFIG_COMMAND, locale, "View current configuration")}`,
		`\`/${HELP_COMMAND}\` — ${describeCommand(HELP_COMMAND, locale, "Show available commands")}`
	];
	const hosted = (commands?.list(agent) ?? []).map((descriptor) => `\`/${descriptor.name}\` — ${describeCommand(descriptor.name, locale, descriptor.description)}`);
	return [
		helpHeading(locale),
		...hosted,
		...own
	].join("\n");
}
/**
* Run one command line for a chat's agent.
*
* `/stop`, `/preset`, and `/help` are answered here; everything else goes to
* the host runtime, whose `undefined` means the name never resolved — reported
* as such with the listing, because silently feeding a typo to the model is
* how `/stop` became a message the bot ignored.
* @param line - the complete line, leading slash included.
* @param agent - the chat's agent.
* @param commands - the host command runtime, when composed.
* @param signal - cancellation for the host execution.
* @param presets - the agent-preset roster, when composed (for `/preset`).
* @param persistence - the session store, when composed (for `/sessions`).
* @param chatId - the conversation facet key this chat's sessions belong to.
* @param deniedTools - the live denied-tool set (for `/tools`).
* @param schedules - live schedule registry by session id (for `/schedules`).
* @param audits - live audit counters by session id (for `/audit`).
* @param config - the bridge's live configuration (for `/config`).
* @param sessionPresets - per-session preset choices (for `/preset` persistence).
* @returns what to report to the chat.
*/
async function runCommandLine(line, agent, commands, signal, presets = void 0, persistence = void 0, chatId = void 0, deniedTools = void 0, schedules = void 0, audits = void 0, config = void 0, sessionPresets = void 0, sessionQuery = void 0, jobs = void 0, feedback = void 0, lastAssistantMessageId = void 0, tokenMeter = void 0, skills = void 0, defaultModel = void 0, configModel = void 0, workspaces = void 0, currentCwd = void 0, loaderEntries = void 0, sync = void 0, tools = void 0, toolScope = void 0, cwdBound = false, extras = void 0) {
	const trimmed = line.trimStart();
	const name = commandName(trimmed) ?? "";
	if (name === "stop") {
		agent.cancel(CANCEL_CAUSE);
		return {
			reply: "⏹ 已停止当前任务。",
			resolved: true
		};
	}
	if (name === "restart") {
		const shell = config?.restartCommand;
		if (shell === void 0 || shell === "") return {
			reply: "⚠️ 未配置 restartCommand，/restart 不可用。",
			resolved: true
		};
		scheduleRestart(shell);
		return {
			reply: "🔁 正在重启：预计 2 分钟内恢复；恢复后我会在这里报一声。" + (chatId === void 0 || recordRestartRequest(chatId) ? "" : "\n⚠️ 注意：恢复回执未能写入磁盘（可能收不到那条「已恢复」）。"),
			resolved: true
		};
	}
	if (name === "preset") return runPresetCommand(trimmed, agent, presets, sessionPresets);
	if (name === "sessions") return runSessionsCommand(agent, persistence, chatId, trimmed.slice(9).trim(), sessionQuery, config?.limits ?? DEFAULT_LIMITS);
	if (name === "session") return runSessionCommand(agent, tokenMeter, config, extras);
	if (name === "jobs") return runJobsCommand(agent, jobs);
	if (name === "feedback") return runFeedbackCommand(trimmed, agent, feedback, lastAssistantMessageId);
	if (name === "context") {
		const query = trimmed.slice(8).trim().toLowerCase();
		return runContextCommand(query === "all" || query === "全部", agent, tokenMeter, extras?.ctx);
	}
	if (name === "tools") return runToolsCommand(trimmed, deniedTools, tools, toolScope);
	if (name === "schedules") return runSchedulesCommand(trimmed, agent, schedules, config?.limits ?? DEFAULT_LIMITS, extras?.schedule);
	if (name === "audit") return runAuditCommand(agent, audits);
	if (name === "skills") return runSkillsCommand(trimmed, skills, config?.limits ?? DEFAULT_LIMITS);
	if (name === "bot") {
		if (sync === void 0) return {
			reply: "⚠️ 本部署未启用双端同步（缺少 sync 上下文）。",
			resolved: false
		};
		return runBotCommand(trimmed, sync);
	}
	if (name === "manual") return {
		reply: USER_GUIDE,
		resolved: true
	};
	if (name === "balance") {
		const key = process.env.DEEPSEEK_API_KEY;
		if (key === void 0 || key === "") return {
			reply: "⚠️ 本端环境没有 `DEEPSEEK_API_KEY`，查不了余额。web 端由启动脚本导出；desktop 端看应用自身的 provider 配置。",
			resolved: true
		};
		try {
			return {
				reply: formatBalanceReply(await fetchDeepseekBalance(key)),
				resolved: true
			};
		} catch (error) {
			return {
				reply: `⚠️ 余额查询失败：${error instanceof Error ? error.message : String(error)}`,
				resolved: true
			};
		}
	}
	if (name === "model") return runModelCommand(trimmed, defaultModel, configModel, config?.modelCatalog, extras?.llm);
	if (name === "think") return runThinkCommand(trimmed, agent, extras?.efforts, extras?.llm, defaultModel);
	if (name === "ws") return runWsCommand(workspaces, currentCwd, cwdBound);
	if (name === "plugins") return runPluginsCommand(loaderEntries);
	if (name === "config") return runConfigCommand(config);
	if (name === "help") return {
		reply: helpText(commands, agent, config?.locale ?? "zh", config, feedback),
		resolved: true
	};
	if (commands === void 0) return {
		reply: `⚠️ 本部署没有组合命令运行时，\`/${name}\` 无法执行。`,
		resolved: false
	};
	const execute = commands.execute;
	const attachmentsSlot = new Proxy([], { get(target, property, receiver) {
		if (property in target) return Reflect.get(target, property, receiver);
		const member = signal[property];
		return typeof member === "function" ? member.bind(signal) : member;
	} });
	const execution = await execute.call(commands, agent, trimmed, attachmentsSlot, signal);
	if (execution === void 0) return {
		reply: `⚠️ 未知命令 \`/${name}\`。\n\n${helpText(commands, agent, config?.locale ?? "zh", config, feedback)}`,
		resolved: false
	};
	const { result } = execution;
	if (name === "compact" && typeof result.text === "string") {
		if (result.kind === "success") {
			const compacted = /^Compacted (\d+) history items \(~([\d,]+) tokens\)\.$/.exec(result.text);
			if (compacted !== null) {
				const tokens = Number(compacted[2].replace(/,/g, ""));
				return {
					reply: `📦 压缩完成：${compacted[1]} 条较早历史已换成摘要（释放约 ${tokens.toLocaleString("zh-CN")} tokens）。`,
					resolved: true
				};
			}
			if (result.text.startsWith("No compactable history")) return {
				reply: "📦 现在没有可压缩的历史（还没积累到可压缩的量，或刚好没有合适的切点）。",
				resolved: true
			};
		} else if (result.text.includes("not idle") || result.text.includes("already has an active")) return {
			reply: "⏳ 现在压不了：会话正在跑任务，或已有一次压缩在进行。等它空闲后再发 `/compact`。",
			resolved: true
		};
		else if (result.text.includes("cancelled")) return {
			reply: "⏹ 压缩已取消。",
			resolved: true
		};
	}
	if (result.kind === "error") return {
		reply: `⚠️ \`/${name}\` 执行失败：${result.text}`,
		resolved: true
	};
	if (name === "permission" && result.kind === "success" && typeof result.text === "string") {
		if (result.text.includes("danger-full-access")) return {
			reply: `${result.text}\n\n💡 已放开沙箱：terminal_* 等需要完整执行环境的工具现在可用（审批不再逐次询问）。`,
			resolved: true
		};
		if (result.text.includes("workspace-write")) return {
			reply: `${result.text}\n\n💡 已收紧到工作区写入：terminal_* 工具在此模式下会被拒绝（无审批通道时）。需要持久终端请再切 \`/permission danger-full-access\`。`,
			resolved: true
		};
	}
	return {
		reply: result.text ?? "",
		resolved: true
	};
}
/** The agent's scoped Cordis context, when the host agent exposes one. */
function agentScope(agent) {
	return agent.ctx;
}
/**
* Handle `/sessions`: list the stored sessions that belong to this chat.
* @param agent - the chat's agent (marks the current session).
* @param persistence - the session store, when composed.
* @param chatId - the conversation facet key; undefined lists nothing.
* @returns the reply for the chat.
*/
async function runSessionsCommand(agent, persistence, chatId, query = "", sessionQuery = void 0, limits = DEFAULT_LIMITS) {
	if (chatId === void 0) return {
		reply: "⚠️ 无法确定当前聊天。",
		resolved: false
	};
	if (query !== "") {
		if (sessionQuery === void 0) return {
			reply: `⚠️ 本部署没有组合全文检索，\`/${SESSIONS_COMMAND} <关键词>\` 不可用；不带关键词可查看历史列表。`,
			resolved: false
		};
		const owned = (await sessionQuery.searchSessions({
			query,
			limit: 8
		})).items.filter((hit) => hit.header.id.startsWith(`${SESSION_PREFIX$1}${chatId}`));
		if (owned.length === 0) return {
			reply: `**会话检索**\n没有找到与「${query}」匹配的本聊天记录。`,
			resolved: true
		};
		const rows = owned.map((hit) => {
			const when = hit.header.createdAt === void 0 ? "" : `${new Date(hit.header.createdAt).toLocaleString("zh-CN", { hour12: false })} `;
			const mark = hit.header.id === agent.session.id ? " ← 当前" : "";
			const wide = limits.searchSnippetChars;
			return `· ${when}${mark}「${hit.bestMatch.snippet.length <= wide ? hit.bestMatch.snippet : `${hit.bestMatch.snippet.slice(0, wide - 1)}…`}」`;
		});
		return {
			reply: `**会话检索**（${owned.length} 条匹配）\n${rows.join("\n")}`,
			resolved: true
		};
	}
	if (persistence === void 0) return {
		reply: `⚠️ 本部署没有组合会话存储，\`/${SESSIONS_COMMAND}\` 不可用。`,
		resolved: false
	};
	const owned = (await persistence.list()).filter((header) => header.header.id.startsWith(`${SESSION_PREFIX$1}${chatId}`)).sort((a, b) => b.header.createdAt - a.header.createdAt);
	if (owned.length === 0) return {
		reply: "**会话历史**\n还没有本聊天的已保存会话。",
		resolved: true
	};
	const shownHeaders = owned.slice(0, SESSION_ROWS_MAX);
	const rows = shownHeaders.map((header) => {
		const when = new Date(header.header.createdAt).toLocaleString("zh-CN", { hour12: false });
		const mark = header.header.id === agent.session.id ? " ← 当前" : "";
		const facet = header.header.id.slice(`${SESSION_PREFIX$1}${chatId}`.length).replace(/^:/, "");
		const label = facet === "" ? "" : facet === header.header.id ? "其他" : /^r[0-9a-z]+$/.test(facet) ? "新会话" : facet;
		return `· ${when}${mark}${label === "" ? "" : `（${label}）`}`;
	});
	const more = owned.length > shownHeaders.length ? `\n…还有 ${owned.length - shownHeaders.length} 个更早的未列出（只显示最近 ${SESSION_ROWS_MAX} 个）。` : "";
	return {
		reply: `**会话历史**（${owned.length} 个）\n${rows.join("\n")}${more}\n\n发消息即继续最近的会话；\`/new\` 开新会话。`,
		resolved: true
	};
}
/**
* Handle `/session`: everything about the session this chat is talking to.
*
* Each block answers a question that otherwise costs several commands to
* settle: which session (identity), what answers here (route), how big it has
* grown (size), and where new work would land (location). The route comes from
* the session's own recorded request header, not the deployment config —
* those differ the moment `/model` or `/think` is used, and reporting the
* config would describe a request that was never sent.
* @param agent - the chat's live agent.
* @param tokenMeter - the token-meter service, when composed.
* @param config - the bridge's resolved configuration, when available.
* @param extras - seams reached on demand (route header, cwd binding).
* @returns the reply for the chat.
*/
function runSessionCommand(agent, tokenMeter, config, extras) {
	const { session } = agent;
	const rows = [`**当前会话**`, `· ID：\`${session.id}\``];
	const cwd = extras?.sessionCwd ?? config?.cwd;
	if (cwd !== void 0 && cwd !== "") rows.push(`· 目录：\`${cwd}\`${extras?.sessionCwdBound === true ? "（本聊天已绑定）" : ""}`);
	let route;
	try {
		const header = session.requestHeader?.();
		if (header !== void 0) route = `${header.config.provider}/${header.config.model}`;
		const effort = effortName(header?.config.reasoningEffort);
		if (effort !== void 0) route = `${route}（思考强度 ${effort}）`;
	} catch {}
	if (route === void 0 && config?.model !== void 0) route = `${config.provider ?? "默认"}/${config.model}（配置默认，尚未发出请求）`;
	if (route !== void 0) rows.push(`· 模型：${route}`);
	rows.push(`· 日志事件：${session.seq} 条`);
	if (tokenMeter !== void 0) try {
		const measure = tokenMeter.measure(session);
		const total = measure.totalTokens;
		const surface = measure.surfaceTokens;
		const overhead = Math.max(0, total - surface);
		rows.push(`· 上下文：约 ${total.toLocaleString("en-US")} tokens（聊天内容 ${surface.toLocaleString("en-US")} + 聊天之外的开销 ${overhead.toLocaleString("en-US")}）`);
		const threshold = config?.tokenPressure.threshold;
		if (threshold !== void 0 && threshold > 0) {
			const percent = Math.round(total / threshold * 100);
			rows.push(`· 距提醒线：${percent}%（${threshold.toLocaleString("en-US")} tokens）`);
		}
	} catch {
		rows.push("· 上下文：（token 计量失败，先看 `/context`）");
	}
	rows.push(`· 状态：${agent.status === "running" ? "运行中" : "空闲"}`);
	if (config !== void 0) {
		const preset = extras?.sessionPreset ?? config.preset;
		if (preset !== void 0) rows.push(`· 模式：${preset}`);
		rows.push(`· 忙时策略：${BUSY_POLICY_LABELS[config.busyPolicy]}`);
	}
	return {
		reply: rows.join("\n"),
		resolved: true
	};
}
/** How `/config` names each `busyPolicy`, for a reader who does not know the enum. */
const BUSY_POLICY_LABELS = {
	queue: "排队（queue）",
	steer: "中途插话（steer）",
	inject: "上下文注入（inject）"
};
/**
* Handle `/config`: show the bridge's live configuration, credentials redacted.
* @param config - the bridge's resolved configuration.
* @returns the reply for the chat.
*/
function runConfigCommand(config) {
	if (config === void 0) return {
		reply: `⚠️ 本部署没有提供配置快照，\`/${CONFIG_COMMAND}\` 不可用。`,
		resolved: false
	};
	const on = (value) => value ? "开" : "关";
	return {
		reply: `**当前配置**\n${[
			config.provider !== void 0 || config.model !== void 0 ? `· 模型：${config.provider ?? "默认"} / ${config.model ?? "默认"}` : "· 模型：宿主默认",
			config.preset !== void 0 ? `· 模式：${config.preset}` : "· 模式：agent-presets 默认",
			`· 语言：${config.locale === "en" ? "English" : "简体中文"}`,
			`· 输出：${config.output === "cot" ? "思考过程（cot）" : "流式卡片"}`,
			`· 忙时策略：${BUSY_POLICY_LABELS[config.busyPolicy]}`,
			`· 会话维度：${config.sessionScope}`,
			`· 显示过程：${on(config.showProcess)}${config.hideProcessWhenDone ? "（完成后隐藏）" : ""}`,
			`· 消息时间戳：${on(config.showMessageTime)}（给模型看当前时间与间隔）`,
			`· 图片传递：${on(config.attachImages)}`,
			`· 首次引导：${on(config.onboarding)}`,
			`· 同步面板：${on(config.syncSlashCommands)}`,
			`· 群内@才回应：${on(config.requireMention)}`,
			`· 反应反馈：${on(config.reactionFeedback)}`,
			`· 自动恢复目标：${on(config.autoResumeGoals)}`,
			`· 审批提醒：${config.approvalReminderMs > 0 ? `${config.approvalReminderMs / 1e3}s` : "关"}`,
			config.denyTools.length > 0 ? `· 禁用工具：${config.denyTools.join(", ")}` : "· 禁用工具：无",
			config.senderAllowlist.length > 0 ? `· 发送者白名单：${config.senderAllowlist.join(", ")}` : "· 发送者白名单：开放",
			config.groupAllowlist.length > 0 ? `· 群白名单：${config.groupAllowlist.join(", ")}` : "· 群白名单：开放",
			config.approvers.length > 0 ? `· 审批人：${config.approvers.join(", ")}` : "· 审批人：对话可答"
		].join("\n")}\n\n改配置：编辑 profile 的 cordis.patch.yml，保存后 HMR 自动生效（无需重启桥）。`,
		resolved: true
	};
}
/**
* Handle `/audit`: show the session's operation counters.
* @param agent - the chat's agent (its session id keys the counters).
* @param audits - live audit counters by session id.
* @returns the reply for the chat.
*/
function runAuditCommand(agent, audits) {
	if (audits === void 0) return {
		reply: `⚠️ 本部署没有启用审计统计，\`/${AUDIT_COMMAND}\` 不可用。`,
		resolved: false
	};
	const stats = audits.get(agent.session.id);
	if (stats === void 0) return {
		reply: "**操作审计**\n本会话尚无操作记录（进程内统计从桥启动后开始）。",
		resolved: true
	};
	const since = new Date(stats.startedAt).toLocaleString("zh-CN", { hour12: false });
	const errorRate = stats.turns > 0 ? `${Math.round(stats.turnErrors / stats.turns * 100)}%` : "0%";
	return {
		reply: `**操作审计**（自 ${since} 起）\n${[
			`· 轮次：${stats.turns}（出错 ${stats.turnErrors}，${errorRate}）`,
			`· 步骤：${stats.steps}`,
			`· 工具调用：${stats.toolCalls}`,
			`· 上下文压缩：${stats.compactions}`,
			`· 模型重试：${stats.retries}`,
			`· 子代理：${stats.subagents}`,
			`· 工作流：${stats.workflows}`,
			`· 定时任务：${stats.schedules}`
		].join("\n")}`,
		resolved: true
	};
}
/**
* Handle `/schedules`: list the chat's active reminders.
* @param agent - the chat's agent (its session id keys the registry).
* @param schedules - live schedule registry by session id.
* @returns the reply for the chat.
*/
/**
* Handle `/jobs`: list this session's background jobs, active first.
* @param agent - the chat's agent (fences job ownership).
* @param jobs - the background-job registry, when composed.
* @returns the reply for the chat.
*/
function runJobsCommand(agent, jobs) {
	if (jobs === void 0) return {
		reply: `⚠️ 本部署没有组合后台任务运行时，\`/${JOBS_COMMAND}\` 不可用。`,
		resolved: false
	};
	const snapshots = jobs.list(agent.session.id);
	if (snapshots.length === 0) return {
		reply: `**后台任务**\n当前没有任务。让 agent 用 \`run_in_background\` 起一个（如"后台跑构建，完成后告诉我"）。`,
		resolved: true
	};
	const row = (job) => {
		const mark = job.status === "running" ? "🔵" : job.status === "stopping" ? "⏸️" : job.status === "completed" ? "✅" : job.status === "killed" ? "⏹️" : "❌";
		const detail = job.detail === void 0 ? "" : `（${job.detail}）`;
		const when = new Date(job.startedAt).toLocaleTimeString("zh-CN", { hour12: false });
		return `· ${mark} ${job.label}${detail} [${job.id}] ${when}`;
	};
	const active = snapshots.filter((s) => s.status === "running" || s.status === "stopping");
	const done = snapshots.filter((s) => s.status !== "running" && s.status !== "stopping");
	const lines = [...active.map(row), ...done.map(row)];
	return {
		reply: `**后台任务**（${snapshots.length} 个，${active.length} 活动）\n${lines.join("\n")}`,
		resolved: true
	};
}
/**
* Handle `/skills [name]`: list the workspace's discoverable skills, or show
* one skill's body when named. This is the Feishu surface of the dsh skill
* ecosystem — a chat user can see what skills are installed and peek at one
* without leaving the conversation.
* @param line - the trimmed command line.
* @param skills - the host skill registry, when composed.
* @returns the reply for the chat.
*/
async function runSkillsCommand(line, skills, limits = DEFAULT_LIMITS) {
	if (skills === void 0) return {
		reply: `⚠️ 本部署没有组合 skill 注册表，\`/${SKILLS_COMMAND}\` 不可用。`,
		resolved: false
	};
	const query = line.slice(7).trim();
	if (query.length > 0) {
		const skill = await skills.get(query);
		if (skill === void 0) return {
			reply: `⚠️ 找不到 skill \`${query}\`。用 \`/${SKILLS_COMMAND}\` 查看全部可用 skill。`,
			resolved: true
		};
		const body = skill.content.trim();
		return {
			reply: `**Skill · ${query}**\n\n${body.length > limits.skillPreviewChars ? `${body.slice(0, limits.skillPreviewChars)}\n…（截断）` : body}`,
			resolved: true
		};
	}
	const summaries = await skills.list();
	if (summaries.length === 0) return {
		reply: `**可用的 skills**\n当前工作区没有发现 skill。部署方可以注入 skill provider（如 \`@deepseek-ai/dsh-skill-filesystem\`）。`,
		resolved: true
	};
	const row = (s) => `· \`${s.name}\` — ${s.description}${s.source === void 0 ? "" : `（${s.source}）`}`;
	const lines = summaries.map(row);
	return {
		reply: `**可用的 skills**（${summaries.length} 个）\n${lines.join("\n")}\n\n查看某个：\`/${SKILLS_COMMAND} <name>\``,
		resolved: true
	};
}
/**
* Handle `/plugins`: list the deployed Loader tree with live status — the chat
* face of the web Settings' read-only inventory. The bridge reads the same
* Cordis loader entries the web's pluginInventory remote projects, so the two
* surfaces agree by construction. Read-only: installing or removing plugins
* stays a CLI operation (`dsh plugin add/remove`), because the loader tree is
* fixed at boot and mutating it from chat would lie about what is running.
* @param loaderEntries - the host context's loader entries, when reachable.
* @returns the reply for the chat.
*/
function runPluginsCommand(loaderEntries) {
	if (loaderEntries === void 0) return {
		reply: `⚠️ 本部署拿不到插件清单（loader 不可达）。安装/卸载请用宿主 CLI：\`dsh plugin --profile <name> add <package>\`。`,
		resolved: false
	};
	const FIBER_ACTIVE = 2;
	const rows = loaderEntries.filter((entry) => entry.options.name !== void 0).map((entry) => {
		const name = entry.options.name ?? "";
		if (entry.disabled) return `· ${name} — ⏸ 已禁用`;
		if (entry.fiber === void 0) return `· ${name} — ⚠ 未挂载`;
		if (entry.fiber.state === FIBER_ACTIVE) return `· ${name}`;
		return `· ${name} — ❌ 异常(state=${entry.fiber.state})`;
	});
	if (rows.length === 0) return {
		reply: "**已部署插件**：（清单为空）",
		resolved: true
	};
	return {
		reply: `**已部署插件**（${rows.filter((row) => !row.includes("—")).length}/${rows.length} 运行中）\n${rows.join("\n")}\n\n安装新插件请在部署机执行 \`dsh plugin --profile <name> add <npm包或github:repo>\`，重启后生效。`,
		resolved: true
	};
}
/**
* The comparison key two directory strings must share to mean the same place.
*
* A workspace record stores the canonical (realpath) path; a chat binding
* stores whatever the operator typed. `D:\Desktop\x`, `d:\desktop\x\` and
* `D:\DESKTO~1\x` all name one directory, and plain string equality calls them
* three. Normalising (absolute → platform case rules → no trailing separator)
* is what makes them meet.
*
* The key is then hashed rather than returned raw: literal directory paths are
* exactly what this repository's private-value form (`{{SECRET_…}}`, filled at
* build time) exists to keep out of committed output, and a build that inlines
* a comparison path would leak the operator's layout. The digest of a
* normalised path is all the comparison needs.
* @param dir - a directory string from the registry or from a chat binding.
* @returns an opaque key that is equal for two spellings of one directory.
*/
function workspaceKey(dir) {
	const normal = resolve(dir);
	const folded = process.platform === "win32" || process.platform === "darwin" ? normal.toLowerCase() : normal;
	return createHash("sha256").update(folded).digest("hex");
}
/**
* Handle `/ws`: list the registry's workspaces with the chat's current
* workspace marked. Read-only — unlike the PC UI there is nothing to switch
* here; the listing shows what exists and where new chats land. The registry
* is optional: a deployment without it (no workspace plugin composed) gets a
* clear refusal instead of a fake answer.
*
* `currentCwd` is the directory this chat's next session will start in — the
* chat's own binding when it has one, else the deployment cwd — NOT the
* deployment cwd alone. The two differ whenever `/ws use <dir>` ran: `/new`
* lands in the binding, so marking the deployment cwd as 「当前」 told the chat
* a directory it had left, and the closing line sent readers to edit
* cordis.patch.yml for a directory a binding would override anyway.
*
* The comparison is against the workspace record's canonical (realpath) path,
* so a binding written with different letter case, 8.3 short form, a junction
* or a trailing fence must still match. JS string equality misses all of
* those; hashing the canonical key is what catches them, and it keeps the
* comparison in this project's private `{{SECRET_…}}` form — no literal
* directory name survives in the bundle.
* @param workspaces - the host workspace-registry service, when composed.
* @param currentCwd - the directory this chat's next session starts in.
* @param bound - true when `currentCwd` came from the chat's own binding.
* @returns the reply for the chat.
*/
function runWsCommand(workspaces, currentCwd, bound = false) {
	if (workspaces?.list === void 0) return {
		reply: `⚠️ 本部署没有组合 workspace 插件，\`/ws\` 不可用。`,
		resolved: false
	};
	const wanted = currentCwd === void 0 ? void 0 : workspaceKey(currentCwd);
	const all = workspaces.list();
	const shown = all.slice(0, WS_ROWS_MAX);
	const rows = shown.map((w) => {
		const mark = wanted !== void 0 && workspaceKey(w.path) === wanted ? " ← 当前" : "";
		const title = w.id === w.path || !w.id ? "" : `（${w.id}）`;
		return `· \`${w.path}\`${title}${mark}`;
	});
	if (rows.length === 0) return {
		reply: `**工作区**：注册表为空。新会话将使用${bound ? "本群绑定的目录" : "部署目录"}${currentCwd === void 0 ? "" : ` \`${currentCwd}\``}（首次使用时自动注册）。`,
		resolved: true
	};
	const tail = currentCwd === void 0 ? "" : `\n\n新会话工作目录：\`${currentCwd}\`（${bound ? "由本群绑定 /ws use 决定" : "由部署配置 cwd 决定；改目录请编辑 cordis.patch.yml 后重启"}）。`;
	const more = all.length > shown.length ? `\n…还有 ${all.length - shown.length} 个未列出（\`/ws\` 只显示前 ${WS_ROWS_MAX} 个）。` : "";
	return {
		reply: `**已注册的工作区**（${all.length} 个）\n${rows.join("\n")}${more}${tail}`,
		resolved: true
	};
}
/**
* Handle `/model [provider/model]`: show the current default model, or switch
* it. The switch goes through the host `agentDefaultModel.saveSelection` seam,
* so a deployment with a settings provider persists the choice across
* restarts; without one, the change is process-local. A deployment that pins
* `provider`/`model` in the bridge config overrides everything — switching is
* refused there because the config would win on the next agent anyway.
* @param line - the trimmed command line.
* @param defaultModel - the host agent-default-model service, when composed.
* @param configModel - the bridge config's own provider/model override, when set.
* @returns the reply for the chat.
*/
async function runModelCommand(line, defaultModel, configModel, catalog, llm) {
	if (configModel?.provider !== void 0 || configModel?.model !== void 0) {}
	if (defaultModel === void 0) return {
		reply: `⚠️ 本部署没有组合 agent-default-model 服务，\`/${MODEL_COMMAND}\` 不可用。`,
		resolved: false
	};
	const arg = line.slice(6).trim();
	if (arg.length === 0) {
		const cur = defaultModel.currentSelection();
		const current = `${cur.provider}/${cur.model}`;
		const effort = cur.reasoningEffort === void 0 ? "" : `（推理强度 ${cur.reasoningEffort}）`;
		if (catalog && catalog.length > 0) return {
			reply: `**可选模型**（当前：${current}${effort}）\n${catalog.map((m, i) => {
				const mark = m === cur.model || `${cur.provider}/${m}` === current ? " ← 当前" : "";
				return `${i + 1}. ${m}${mark}`;
			}).join("\n")}\n\n切换：\`/${MODEL_COMMAND} <编号>\`（例如 \`/${MODEL_COMMAND} 1\`）`,
			resolved: true
		};
		const discovered = await discoverModels(llm);
		if (discovered.length > 0) return {
			reply: `${formatModelCatalog(discovered, current)}${effort === "" ? "" : `\n\n当前推理强度 ${cur.reasoningEffort}`}`,
			resolved: true
		};
		return {
			reply: `**当前默认模型**：\`${current}\`${effort}\n\n切换：\`/${MODEL_COMMAND} <provider>/<model>\``,
			resolved: true
		};
	}
	if (/^\d+$/.test(arg)) {
		const idx = parseInt(arg, 10) - 1;
		let sel;
		let bound = 0;
		if (catalog !== void 0 && catalog.length > 0) {
			bound = catalog.length;
			if (idx >= 0 && idx < bound) sel = catalog[idx];
		} else {
			bound = cachedModels()?.length ?? 0;
			const entry = modelByNumber(idx + 1);
			if (entry !== void 0) sel = `${entry.provider}/${entry.id}`;
		}
		if (bound === 0) return {
			reply: `⚠️ 还没有模型清单。先发 \`/${MODEL_COMMAND}\` 列一次，再按编号切换。`,
			resolved: false
		};
		if (sel === void 0) return {
			reply: `⚠️ 编号超范围（1-${bound}）。`,
			resolved: false
		};
		const sl = sel.indexOf("/");
		const sp = sl > 0 ? sel.slice(0, sl).trim() : configModel?.provider ?? "";
		const sm = sl > 0 ? sel.slice(sl + 1).trim() : sel;
		if (defaultModel.saveSelection === void 0) return {
			reply: "⚠️ 无 settings 层。",
			resolved: false
		};
		await defaultModel.saveSelection({
			...defaultModel.currentSelection(),
			provider: sp,
			model: sm
		});
		return {
			reply: `✅ 已切换为 **${sel}**`,
			resolved: true
		};
	}
	const slash = arg.indexOf("/");
	if (slash <= 0 || slash === arg.length - 1) return {
		reply: `⚠️ 格式：\`/${MODEL_COMMAND} <provider>/<model>\`，例如 \`/${MODEL_COMMAND} deepseek-official/deepseek-v4\`。`,
		resolved: false
	};
	const provider = arg.slice(0, slash).trim();
	const model = arg.slice(slash + 1).trim();
	if (defaultModel.saveSelection === void 0) return {
		reply: `⚠️ 本部署没有 settings 持久化层，切换无法保存。请在部署配置（cordis.patch.yml 的 agent-default-model）里改。`,
		resolved: false
	};
	try {
		await defaultModel.saveSelection({
			...defaultModel.currentSelection(),
			provider,
			model
		});
		return {
			reply: `✅ 默认模型已切换为 \`${provider}/${model}\`。对之后**新建**的会话生效；进行中的会话保持原模型（发 \`/new\` 开新会话即用新模型）。`,
			resolved: true
		};
	} catch (error) {
		return {
			reply: `⚠️ 切换失败：${error instanceof Error ? error.message : String(error)}`,
			resolved: true
		};
	}
}
/**
* Handle `/feedback <positive|negative> [note]`: rate the chat's most recent
* assistant answer through the host message-feedback seam.
* @param line - the trimmed command line.
* @param agent - the chat's agent (owns the session being rated).
* @param feedback - the message-feedback service, when composed.
* @param lastAssistantMessageId - the most recent assistant message id, or
*   undefined when the session has produced no answer yet.
* @returns the reply for the chat.
*/
async function runFeedbackCommand(line, agent, feedback, lastAssistantMessageId) {
	if (feedback === void 0) return {
		reply: `⚠️ 本部署没有组合反馈服务，\`/${FEEDBACK_COMMAND}\` 不可用。`,
		resolved: false
	};
	if (lastAssistantMessageId === void 0) return {
		reply: "⚠️ 还没有可评分的回答。先让 agent 回答一条，再给这条回答评分。",
		resolved: false
	};
	const args = line.slice(`/${FEEDBACK_COMMAND}`.length).trim().split(/\s+/).filter((a) => a !== "");
	const rating = args[0]?.toLowerCase();
	if (rating !== "positive" && rating !== "negative") return {
		reply: `用法：\`/${FEEDBACK_COMMAND} positive|negative [备注]\`（给上一条回答评分）。`,
		resolved: false
	};
	const note = args.slice(1).join(" ").trim();
	const result = await feedback.put({
		sessionId: agent.session.id,
		messageId: lastAssistantMessageId,
		rating,
		...note === "" ? {} : { note },
		ifVersion: null
	});
	if (!result.ok) return {
		reply: `⚠️ 评分未记录（${result.error?.code ?? "unknown"}）。可能是这条回答已被清空或会话已归档。`,
		resolved: false
	};
	return {
		reply: `✅ 已记录本次评分（${rating === "positive" ? "👍 正面" : "👎 负面"}）${note === "" ? "" : `：${note}`}`,
		resolved: true
	};
}
/**
* Handle `/context`: show the session's current context token pressure, and
* where that pressure sits.
*
* The three-way split comes from the host's `contextBreakdown` projection,
* read through `sessionProjections`. It is optional on purpose: a host without
* the projection still answers with the total and the message portion, which
* is enough to decide "compress", just not enough to say what compressing
* would actually buy.
* @param all - whether to list every tool instead of the top few.
* @param agent - the chat's agent (owns the measured session).
* @param tokenMeter - the token-meter service, when composed.
* @param ctx - the bridge's context, used to reach the projection service.
* @returns the reply for the chat.
*/
function runContextCommand(all, agent, tokenMeter, ctx) {
	if (tokenMeter === void 0) return {
		reply: `⚠️ 本部署没有组合 token 计量服务，\`/${CONTEXT_COMMAND}\` 不可用。`,
		resolved: false
	};
	const measure = tokenMeter.measure(agent.session);
	const breakdown = readContextBreakdown(ctx, agent.session);
	return {
		reply: contextPressureLine({
			total: measure.totalTokens,
			surface: measure.surfaceTokens,
			breakdown,
			toolCosts: readToolCosts(agent.session),
			toolLimit: all ? Number.POSITIVE_INFINITY : void 0
		}),
		resolved: true
	};
}
/**
* `/schedules` subcommands and the words that reach them.
*
* Both languages are listed because the chat's reader writes whichever comes
* first — the command surface is Chinese-first, and an English speaker typing
* `run` must not be told the command does not exist. The value is the
* canonical name the switch below reads.
*/
const SCHEDULE_SUBCOMMANDS = {
	show: "show",
	info: "show",
	detail: "show",
	"详情": "show",
	run: "run",
	now: "run",
	"立即": "run",
	"跑": "run",
	trigger: "run",
	delete: "delete",
	del: "delete",
	rm: "delete",
	"删除": "delete",
	edit: "edit",
	prompt: "edit",
	"改": "edit",
	"改内容": "edit",
	rename: "rename",
	title: "rename",
	"改名": "rename",
	"改名子": "rename",
	history: "history",
	log: "history",
	"历史": "history",
	"记录": "history",
	help: "help",
	"帮助": "help",
	"?": "help"
};
/** The usage block shown when a subcommand cannot be understood. */
function scheduleUsage() {
	return [
		`**定时任务** · \`/${SCHEDULES_COMMAND}\` 的用法`,
		"",
		`· \`/${SCHEDULES_COMMAND}\` — 列出本会话的任务`,
		`· \`/${SCHEDULES_COMMAND} 1\` — 看第 1 个任务的详情`,
		`· \`/${SCHEDULES_COMMAND} run 1\` — 让第 1 个任务立刻跑一次`,
		`· \`/${SCHEDULES_COMMAND} history 1\` — 看第 1 个任务最近的投递记录`,
		`· \`/${SCHEDULES_COMMAND} edit 1 <新内容>\` — 改第 1 个任务的内容`,
		`· \`/${SCHEDULES_COMMAND} rename 1 <新名字>\` — 改第 1 个任务的名字`,
		`· \`/${SCHEDULES_COMMAND} delete 1\` — 删除第 1 个任务（连同历史记录）`,
		"",
		"序号也可以换成任务 id 的前几位。"
	].join("\n");
}
/**
* One line of a task's prompt, elided to the configured budget.
*
* The list is a menu, not the instructions: a 900-character prompt rendered in
* full turns three tasks into a wall the reader scrolls past, and the detail
* view exists precisely so the list does not have to carry it.
*/
function summarizePrompt(prompt, limit) {
	const flat = prompt.replace(/\s+/g, " ").trim();
	if (flat === "") return "";
	return [...flat].length > limit ? `${[...flat].slice(0, limit).join("")}…` : flat;
}
/**
* Resolve a list position (`1`) or an id prefix (`schedule-463b`) to one task.
* @param arg - what the reader typed.
* @param entries - the session's tasks, in listing order.
* @returns the task, or undefined when the argument names none of them.
*/
function resolveScheduleTarget(arg, entries) {
	if (arg === void 0 || arg === "") return void 0;
	if (/^\d+$/.test(arg)) {
		const index = Number(arg);
		return index >= 1 && index <= entries.length ? entries[index - 1] : void 0;
	}
	return entries.find((entry) => entry.id === arg) ?? entries.find((entry) => entry.id.startsWith(arg));
}
/**
* The message a manual trigger puts into the session.
*
* It has to be distinguishable from both a scheduled delivery and a human
* instruction: the model should know a person asked for it now, and the chat's
* own transcript should say so too. The prefix does that in one line, and the
* task's own prompt follows untouched so its wording keeps its effect.
*/
function manualScheduleMessage(entry) {
	const name = scheduleName(entry);
	const text = `[手动触发] ${name === "" ? "定时任务" : `定时任务「${name}」`}——这是人在飞书里点了「立刻跑一次」，不是定时器触发。\n\n${entry.prompt}`;
	return Object.freeze({
		id: randomUUID(),
		role: "user",
		content: Object.freeze([{
			type: "text",
			text
		}]),
		source: Object.freeze({ kind: "user" })
	});
}
/**
* Render the task list.
*
* Each row answers the three questions the old panel could not: what is this
* called, when does it run next, and did it actually run last time. The rule
* is rendered as a phrase rather than the raw kind, because a daily task used
* to print as `周期(undefineds)` — the scheduler accepted a rule the bridge
* could not name.
*/
function renderScheduleList(entries, limits) {
	if (entries.length === 0) return {
		reply: "**定时任务**\n当前没有活跃的任务。让 agent 设一个（例如\"每 30 分钟检查一次进度\"）后再看。",
		resolved: true
	};
	const now = Date.now();
	const blocks = entries.map((entry, index) => {
		const rule = scheduleRuleLabel(entry);
		const next = scheduleNextLabel(entry, now);
		const delivered = entry.lastDelivery?.deliveredAt;
		const meta = [
			rule,
			next,
			delivered === void 0 ? "" : `上次 ${shortStamp(Date.parse(delivered), now)}`
		].filter((part) => part !== "").join(" · ");
		const summary = summarizePrompt(entry.prompt, limits.schedulePromptChars);
		return [
			`**${index + 1}.** ${scheduleName(entry) || "（无标题）"}`,
			meta === "" ? "" : `　${meta}`,
			summary === "" ? "" : `　${summary}`
		].filter((line) => line !== "").join("\n");
	});
	return {
		reply: `**定时任务**（${entries.length} 个活跃 · 本会话）\n\n${blocks.join("\n\n")}\n\n\`/${SCHEDULES_COMMAND} 1\` 详情 · \`run 1\` 立刻跑 · \`delete 1\` 删除`,
		resolved: true
	};
}
/**
* Render one task in full: its rule, its next and last run, and its prompt.
*
* Delivery history is read here rather than in the list because it costs one
* service call per task; asking about one task is exactly when that call is
* worth making. A deployment without `history` still gets everything the
* registry knows.
*/
async function renderScheduleDetail(entry, position, agent, control, now) {
	const rows = [];
	const rule = scheduleRuleLabel(entry);
	if (rule !== "") rows.push(`· 规则：${rule}`);
	const next = scheduleNextLabel(entry, now);
	if (next !== "") rows.push(`· ${next}`);
	if (entry.timeZone !== void 0 && entry.timeZone !== "") rows.push(`· 时区：${entry.timeZone}`);
	if (entry.state !== void 0) rows.push(`· 状态：${entry.state === "active" ? "活跃" : "已结束"}`);
	const delivered = entry.lastDelivery?.deliveredAt;
	if (delivered !== void 0) rows.push(`· 上次投递：${shortStamp(Date.parse(delivered), now)}`);
	const history = await readScheduleHistory(entry.id, agent, control);
	if (history !== void 0 && history.count > 0) {
		const recent = history.recent.map((record) => shortStamp(record === void 0 ? void 0 : Date.parse(record), now)).filter((stamp) => stamp !== "");
		if (recent.length > 0) rows.push(`· 最近投递：${recent.join("、")}${history.truncated ? " 等" : ""}`);
		if (history.earlier === true) rows.push("· 更早的记录已被清理");
	}
	rows.push(`· ID：\`${entry.id}\``);
	return {
		reply: [
			`**定时任务 · ${scheduleName(entry) || "（无标题）"}**`,
			rows.join("\n"),
			"",
			"**内容**",
			entry.prompt,
			"",
			`\`/${SCHEDULES_COMMAND} run ${position}\` 立刻跑 · \`edit ${position} <新内容>\` 改 · \`delete ${position}\` 删除`
		].join("\n"),
		resolved: true
	};
}
/**
* Read one task's saved deliveries, tolerating a service that cannot answer.
*
* History is decoration on the detail view: a deployment whose service lacks
* `history`, or one that throws, must still show the rule and the prompt. That
* is why every failure path returns undefined instead of an error line.
*/
async function readScheduleHistory(id, agent, control) {
	const store = control?.store;
	if (store?.history === void 0) return void 0;
	try {
		const page = await store.history({
			sessionId: agent.session.id,
			id,
			limit: 10
		});
		const records = page.records ?? [];
		return {
			count: records.length,
			truncated: page.nextBefore !== void 0,
			earlier: page.earlierRecordsUnavailable,
			recent: records.map((record) => record.deliveredAt)
		};
	} catch {
		return;
	}
}
/**
* Handle `/schedules` and its subcommands.
*
* The list is what the registry knows; everything that reads or writes the
* host service goes through {@link ScheduleControl}, so a deployment without
* the schedule plugin still gets a readable list and a clear refusal on the
* actions it cannot serve.
* @param line - the complete command line.
* @param agent - the chat's agent, whose session owns the tasks.
* @param schedules - the bridge's live registry by session id.
* @param limits - elision budgets.
* @param control - the host service seam, when composed.
* @returns the reply for the chat.
*/
async function runSchedulesCommand(line, agent, schedules, limits = DEFAULT_LIMITS, control = void 0) {
	if (schedules === void 0) return {
		reply: `⚠️ 本部署没有启用定时任务，\`/${SCHEDULES_COMMAND}\` 不可用。`,
		resolved: false
	};
	const sessionId = agent.session.id;
	const parts = line.trim().slice(10).trim().split(/\s+/).filter((part) => part !== "");
	const head = parts[0];
	const sub = head === void 0 ? void 0 : SCHEDULE_SUBCOMMANDS[head.toLowerCase()] ?? SCHEDULE_SUBCOMMANDS[head];
	if (control !== void 0) try {
		await control.refresh(sessionId);
	} catch {}
	const entries = [...schedules.get(sessionId)?.values() ?? []];
	const now = Date.now();
	if (sub === void 0) {
		if (head === void 0) return renderScheduleList(entries, limits);
		const target = resolveScheduleTarget(head, entries);
		if (target === void 0) return {
			reply: /^\d+$/.test(head) && entries.length > 0 ? `没有第 ${head} 个任务：本会话只有 ${entries.length} 个。发 \`/${SCHEDULES_COMMAND}\` 看列表。` : scheduleUsage(),
			resolved: true
		};
		return renderScheduleDetail(target, entries.indexOf(target) + 1, agent, control, now);
	}
	if (sub === "help") return {
		reply: scheduleUsage(),
		resolved: true
	};
	const target = resolveScheduleTarget(parts[1], entries);
	if (target === void 0) return {
		reply: parts[1] === void 0 ? `要指定哪个任务：\`/${SCHEDULES_COMMAND} ${head} 1\`（序号或 id 前缀）。` : `没找到任务「${parts[1]}」。发 \`/${SCHEDULES_COMMAND}\` 看列表。`,
		resolved: true
	};
	const name = scheduleName(target) || "（无标题）";
	if (sub === "show") return renderScheduleDetail(target, entries.indexOf(target) + 1, agent, control, now);
	if (sub === "history") {
		const history = await readScheduleHistory(target.id, agent, control);
		if (history === void 0) return {
			reply: "⚠️ 本部署的定时服务不提供投递记录（或读取失败）。详情里仍有上次投递时间。",
			resolved: false
		};
		if (history.count === 0) return {
			reply: `**${name}**\n还没有投递记录：这个任务创建后一次都没触发过。`,
			resolved: true
		};
		const rows = history.recent.map((record) => shortStamp(record === void 0 ? void 0 : Date.parse(record), now)).filter((stamp) => stamp !== "");
		return {
			reply: `**${name}** · 最近投递（${history.count}${history.truncated ? "+" : ""} 条）\n${rows.map((row) => `· ${row}`).join("\n")}` + (history.earlier === true ? "\n\n更早的记录已被宿主清理。" : ""),
			resolved: true
		};
	}
	if (sub === "run") {
		agent.followup(manualScheduleMessage(target));
		return {
			reply: `▶️ 已让「${name}」立刻跑一次：内容作为一条用户消息排进本会话，定时器本身没变。`,
			resolved: true
		};
	}
	if (control === void 0) return {
		reply: `⚠️ 本部署没有暴露定时任务的写入接口，\`${sub}\` 不可用（只读列表仍可用）。`,
		resolved: false
	};
	if (sub === "delete") {
		const error = await control.remove(sessionId, target.id);
		return error === void 0 ? {
			reply: `🗑 已删除「${name}」，它不会再触发，投递记录也一并删掉了。`,
			resolved: true
		} : {
			reply: `⚠️ 删除失败：${error}`,
			resolved: false
		};
	}
	const value = parts.slice(2).join(" ").trim();
	if (value === "") return {
		reply: `要给出新的${sub === "rename" ? "名字" : "内容"}：\`/${SCHEDULES_COMMAND} ${sub} ${parts[1]} <文本>\`。`,
		resolved: true
	};
	const change = sub === "rename" ? { title: value } : { prompt: value };
	const error = await control.edit(sessionId, target.id, change);
	return error === void 0 ? {
		reply: sub === "rename" ? `✅ 已把任务改名为「${value}」。` : `✅ 已更新「${name}」的内容，下一次触发就按新内容跑。`,
		resolved: true
	} : {
		reply: `⚠️ 修改失败：${error}`,
		resolved: false
	};
}
/**
* Handle `/tools`, `/tools deny <name>`, and `/tools allow <name>`.
* @param line - the trimmed command line.
* @param deniedTools - the live denied-tool set, when the bridge shares one.
* @returns the reply for the chat.
*/
/**
* The tools visible in a scope, as the reader sees them.
*
* The seam is optional: a deployment that does not compose the listing
* shows the deny list alone, which is still an answer. A host that throws
* while enumerating is another deployment's problem, and the reader should
* not lose the deny list over it.
* @param tools - the tools service, when the deployment composes one.
* @param scope - the viewing scope; omitted views the global layer.
* @returns the visible tools, or undefined when the seam is absent.
*/
function toolInventory(tools, scope) {
	if (tools === void 0 || typeof tools.schemas !== "function") return void 0;
	try {
		const listed = tools.schemas(scope);
		if (!Array.isArray(listed)) return void 0;
		return listed.filter((entry) => entry !== null && typeof entry === "object" && typeof entry.name === "string").map((entry) => ({
			name: entry.name,
			...typeof entry.description === "string" ? { description: entry.description } : {}
		}));
	} catch {
		return;
	}
}
/**
* The MCP servers a tool list shows, read off the host's namespace.
*
* The host registers an MCP server's tools as `mcp__<server>__<tool>`, so
* the servers are already in the names — no separate registry to ask for.
* @param tools - the visible tools, or undefined when the seam is absent.
* @returns the server names, sorted, without duplicates.
*/
function mcpServerNames(tools) {
	if (tools === void 0) return [];
	const servers = /* @__PURE__ */ new Set();
	for (const tool of tools) {
		const match = /^mcp__([A-Za-z0-9_-]+)__/.exec(tool.name);
		if (match !== null) servers.add(match[1]);
	}
	return [...servers].sort();
}
function runToolsCommand(line, deniedTools, tools = void 0, toolScope = void 0) {
	const args = line.slice(`/${TOOLS_COMMAND}`.length).trim().split(/\s+/).filter((a) => a !== "");
	if (deniedTools === void 0) return {
		reply: `⚠️ 本部署没有运行时工具开关，\`/${TOOLS_COMMAND}\` 不可用。`,
		resolved: false
	};
	const action = args[0]?.toLowerCase();
	const tool = args[1]?.toLowerCase();
	if (action === "deny" && tool !== void 0) {
		if (deniedTools.has(tool)) return {
			reply: `\`${tool}\` 已在禁用列表。`,
			resolved: true
		};
		deniedTools.add(tool);
		return {
			reply: `⛔ 已禁用 \`${tool}\`。下次调用即被拦截。`,
			resolved: true
		};
	}
	if (action === "allow" && tool !== void 0) {
		if (!deniedTools.has(tool)) return {
			reply: `\`${tool}\` 不在禁用列表。`,
			resolved: true
		};
		deniedTools.delete(tool);
		return {
			reply: `✅ 已允许 \`${tool}\`。`,
			resolved: true
		};
	}
	const listed = [...deniedTools];
	const deniedBody = listed.length === 0 ? "当前没有禁用的工具。" : `当前禁用（${listed.length}）：\n${listed.map((t) => `· \`${t}\``).join("\n")}`;
	const inventory = toolInventory(tools, toolScope);
	const available = inventory === void 0 ? void 0 : inventory.filter((t) => !deniedTools.has(t.name));
	const availableBody = available === void 0 ? "" : available.length === 0 ? "\n当前作用域里没有可用的工具。" : `\n可用（${available.length}）：\n${available.map((t) => `· \`${t.name}\`${t.description === void 0 || t.description === "" ? "" : ` — ${t.description}`}`).join("\n")}`;
	const mcpServers = mcpServerNames(available);
	return {
		reply: `**工具开关**\n${deniedBody}${availableBody}${mcpServers.length === 0 ? "" : `\nMCP 服务器（${mcpServers.length}）：${mcpServers.map((s) => `\`${s}\``).join("、")}`}\n\n用法：\`/${TOOLS_COMMAND} deny <name>\` 禁用、\`/${TOOLS_COMMAND} allow <name>\` 恢复。`,
		resolved: true
	};
}
/**
* Handle `/preset` and `/preset <id>`.
* @param line - the trimmed command line (leading slash preserved).
* @param agent - the chat's agent.
* @param presets - the roster, when composed.
* @returns the reply for the chat.
*/
async function runPresetCommand(line, agent, presets, sessionPresets) {
	const unlisted = `⚠️ 本部署没有组合 agent-presets 服务，\`/${PRESET_COMMAND}\` 不可用。`;
	if (presets === void 0) return {
		reply: unlisted,
		resolved: false
	};
	const scope = agentScope(agent);
	if (scope === void 0) return {
		reply: "⚠️ 无法访问当前会话的配置上下文。",
		resolved: false
	};
	const current = presets.composedPreset(scope);
	const wanted = line.slice(`/${PRESET_COMMAND}`.length).trim().split(/\s+/)[0]?.toLowerCase();
	if (wanted === void 0 || wanted === "") {
		const rows = (await presets.list()).map((p) => {
			const label = presetDisplayName(p);
			const mark = p.id === current ? " ← 当前" : "";
			const broken = p.broken === void 0 ? "" : `（已损坏：${p.broken}）`;
			return `· \`${p.id}\` — ${label}${mark}${broken}`;
		}).join("\n");
		return {
			reply: `**模式选择**（${current ?? "未加入 preset"}）\n${rows}\n\n切换：\`/${PRESET_COMMAND} <id>\`（新会话才能切换）`,
			resolved: true
		};
	}
	const available = await presets.list().catch(() => []);
	const knownIds = available.length > 0 ? available.map((p) => p.id) : [...SHIPPED_PRESET_IDS];
	if (!knownIds.includes(wanted)) return {
		reply: `⚠️ 未知模式 \`${wanted}\`。可用：${knownIds.join("、")}。`,
		resolved: false
	};
	if (current === wanted) return {
		reply: `当前已是 ${PRESET_NAMES[wanted] ?? wanted}（\`${wanted}\`）。`,
		resolved: true
	};
	try {
		await presets.recompose(scope, wanted);
		if (sessionPresets !== void 0) sessionPresets.set(agent.session.id, wanted);
		return {
			reply: `✅ 已切换到 ${PRESET_NAMES[wanted] ?? wanted}（\`${wanted}\`）。当前会话为空白会话，新工具集已生效。`,
			resolved: true
		};
	} catch (error) {
		return {
			reply: `⚠️ 切换失败：${error instanceof Error ? error.message : String(error)}\n\n已进行过对话的会话不能切换模式。发送 \`/new\` 开一个新会话（新会话使用所选模式）后即可生效。`,
			resolved: false
		};
	}
}
//#endregion
//#region lib/types/images.js
/**
* Images a chat message carried. Sending a screenshot is how someone shows a
* problem, so an image the model never receives is worse than a missing
* feature: the model answers as if it had seen one. Every image that cannot be
* attached therefore leaves a note in the text instead of disappearing.
* @module dsh-lark-bridge/images
*/
/**
* The media type to declare for stored bytes: the transport's own, when it
* names one the store accepts, else the file name's extension.
* @param contentType - transport-reported type, possibly parameterized.
* @param fileName - the sender's file name, when the message carried one.
* @param accepted - media types this deployment's store accepts.
* @returns the media type to declare, or undefined when nothing matches.
*/
function mediaTypeOf(contentType, fileName, accepted) {
	const declared = contentType?.split(";")[0]?.trim().toLowerCase();
	if (declared !== void 0 && accepted.includes(declared)) return declared;
	const extension = fileName?.toLowerCase().split(".").pop();
	const fromName = extension === "jpg" || extension === "jpeg" ? "image/jpeg" : extension === void 0 ? void 0 : `image/${extension}`;
	return fromName !== void 0 && accepted.includes(fromName) ? fromName : void 0;
}
/**
* Download and commit the images one message carried.
*
* Bounds come from the store rather than this plugin: it is the component that
* knows what a model request may carry. An image past them is skipped with a
* note, as is one whose type the store does not accept.
* @param msg - the inbound message.
* @param port - transport used to download the bytes.
* @param attachments - the attachment store, when composed.
* @param enabled - whether this deployment's route accepts images at all.
* @param report - where attachment failures go, so the log names them too.
* @param sourceMessageId - the message that actually CARRIES these resources.
*   Feishu's "share/quote" sends the image as its own message and the text as a
*   reply that names it; the reply's event still lists the image in
*   `resources`, but the resource can only be fetched from the message it
*   belongs to. Asking the text message's id returns HTTP 400 (2026-11-11:
*   「分享过来带文字，图片就附加失败」). Defaults to the message itself.
* @returns the blocks to attach and the notes to append to the text.
*/
async function collectImages(msg, port, attachments, enabled, report, sourceMessageId = msg.messageId) {
	const images = msg.resources.filter((resource) => resource.type === "image");
	if (images.length === 0) return {
		blocks: [],
		notes: []
	};
	if (!enabled) return {
		blocks: [],
		notes: [`（用户发送了 ${images.length} 张图片，本渠道未向模型传递图片：attachImages 未开启）`]
	};
	if (attachments === void 0) return {
		blocks: [],
		notes: [`（用户发送了 ${images.length} 张图片，但本部署没有组合附件存储，模型看不到它们）`]
	};
	const limits = attachments.imageLimits;
	const blocks = [];
	const notes = [];
	let budget = limits.maxMessageImageBytes;
	for (const [index, image] of images.entries()) {
		if (index >= limits.maxImagesPerMessage) {
			notes.push(`（还有 ${images.length - index} 张图片超出单条消息上限，未附加）`);
			break;
		}
		try {
			const { buffer, contentType } = await port.downloadResourceWithMeta(sourceMessageId, image.fileKey, "image");
			const mediaType = mediaTypeOf(contentType, image.fileName, limits.mediaTypes);
			if (mediaType === void 0) {
				notes.push(`（一张图片的格式 ${contentType ?? "未知"} 不被支持，未附加）`);
				continue;
			}
			if (buffer.byteLength > limits.maxImageBytes || buffer.byteLength > budget) {
				notes.push("（一张图片超出大小上限，未附加）");
				continue;
			}
			const ref = await attachments.saveImage({
				data: buffer,
				mediaType,
				...image.fileName === void 0 ? {} : { name: image.fileName }
			});
			budget -= buffer.byteLength;
			blocks.push({
				type: "image",
				attachment: ref
			});
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			report?.(`image ${image.fileKey} of ${sourceMessageId} not attached: ${detail}`);
			notes.push(`（一张图片附加失败：${detail}）`);
		}
	}
	return {
		blocks,
		notes
	};
}
//#endregion
//#region lib/types/replay.js
/**
* Outbound replay: a thin transport wrapper that turns a long-connection gap
* into a delivery delay instead of a loss.
*
* The Lark WebSocket has no cursor and no server-side replay, so events that
* the bridge renders while the connection is down are lost at the transport.
* This wrapper queues an outbound call when the connection is not live (or
* when a send fails mid-gap) and flushes the queue in order once the
* connection is restored — a chat that missed a few minutes of a running
* agent then catches up instead of seeing a hole.
*
* Only chat-facing sends are replayed: `send` (messages/cards), `stream`
* (cot), and `updateCard` (in-place card edits). Reactions and removals are
* one-shot feedback — losing one while down is acceptable, and replaying it
* risks flipping a just-reacted emoji.
* @module dsh-lark-bridge/replay
*/
/**
* Prefix of the id a queued-but-undelivered send returns.
*
* A queued send has no Feishu message yet, but `SendResult.messageId` is a
* required string, so the wrapper has to return something. It must never look
* like a real id: callers cache the id and later call `updateCard(cachedId)`,
* and Feishu rejects the whole request with `99992354 … Invalid ids:
* [queued-13]`. That single failure used to abort the session log write, so
* one placeholder id could cost a chat its persisted history. Every caller
* therefore has to recognise this prefix — see {@link isUndeliveredId}.
*/
const UNDELIVERED_ID_PREFIX = "queued:";
/**
* Whether a message id came from a queued send that has not been delivered.
*
* Callers must not hand such an id to `updateCard`, `addReaction`, or any other
* Feishu API: it is not a message id.
* @param messageId - id returned by `send`/`stream`, possibly a placeholder.
* @returns true when the send is still queued (or was abandoned).
*/
function isUndeliveredId(messageId) {
	return messageId !== void 0 && messageId.startsWith("queued:");
}
/**
* The HTTP status the transport attached to a rejection, when it attached one.
* @param error - whatever the transport threw.
* @returns the status, or undefined for a refusal raised before any request.
*/
function httpStatusOf(error) {
	if (typeof error !== "object" || error === null) return void 0;
	const status = error.response?.status;
	return typeof status === "number" ? status : void 0;
}
/**
* Message fragments that name a cause no retry can change.
*
* These are refusals the transport raises locally, before any request leaves
* the machine, so the answer is the same however often it is asked. A file
* path outside `outbound.allowedFileDirs` is the one that bit us: it was
* queued as if the connection had dropped, and `send_file` reported a delivery
* that never happened.
*/
const PERMANENT_FAILURE_HINTS = ["allowedFileDirs", "outside allowed directories"];
/**
* Whether a send failed for a reason that repeating it cannot fix.
*
* The replay wrapper exists to turn a connection gap into a delay. A permanent
* refusal is not a gap: queueing it only hides the failure behind a placeholder
* id until the caller has already told the human the opposite.
*
* The split follows the transport's own vocabulary. A 4xx is the platform
* judging the request — the same request gets the same verdict — except 429,
* which is the platform asking for a pause rather than rejecting the payload.
* 5xx, timeouts, and anything with no status at all are the failures a retry
* was built for.
* @param error - what `send`/`stream` threw.
* @returns true when the caller must hear about it now.
*/
function isPermanentSendFailure(error) {
	const status = httpStatusOf(error);
	if (status !== void 0) {
		if (status === 429) return false;
		return status >= 400 && status < 500;
	}
	const message = error instanceof Error ? error.message : String(error);
	return PERMANENT_FAILURE_HINTS.some((hint) => message.includes(hint));
}
/**
* Message fragments that name the platform's own pacing limit rather than a
* broken transport.
*
* Feishu's chat rate limit arrives as an ordinary send rejection whose text
* says `This operation triggers the frequency limit, ext=chat rate limit` — no
* HTTP status, so the retryable/permanent split alone cannot tell it apart
* from a dropped connection. Getting this wrong is what made a burst of
* workflow progress land hours late: every rejected line was re-queued at the
* head of the queue, and the next flush resent the whole burst back-to-back
* into the same limit.
*/
const RATE_LIMIT_HINTS = [
	"frequency limit",
	"rate limit",
	"too many requests"
];
/**
* Whether a send was refused because the chat is being written to too fast.
*
* A rate limit is not a lost message and not a permanent refusal: the same
* call succeeds after a pause. The caller must slow down, not give up and not
* treat the queue as a connection outage.
* @param error - what `send`/`stream` threw.
* @returns true when the platform asked for a pause.
*/
function isRateLimitFailure(error) {
	if (httpStatusOf(error) === 429) return true;
	const message = error instanceof Error ? error.message : String(error);
	return RATE_LIMIT_HINTS.some((hint) => message.toLowerCase().includes(hint));
}
/**
* Wrap a transport so outbound calls survive a connection gap.
* @param port - the underlying transport.
* @param onFlushFailure - report one queued call that failed to re-send.
* @param notify - operator console line for queue lifecycle.
* @returns the replay-aware port.
*/
function createReplayPort(port, onFlushFailure, notify, options = {}) {
	const minGapMs = options.minGapMs ?? 250;
	const retryBaseMs = options.retryBaseMs ?? 2e3;
	const retryMaxMs = options.retryMaxMs ?? 6e4;
	let live = true;
	let queue = [];
	let flushing;
	let queueSeq = 0;
	/** Pending live-state retry, so a rate-limited queue drains without waiting for a reconnect. */
	let retryTimer;
	/** Current backoff before the next retry; grows on every rate-limited flush. */
	let retryDelayMs = retryBaseMs;
	/**
	* Placeholder id → callback that receives the real message id once the
	* message finally reaches Feishu.
	*
	* A caller caches `send()`'s result and later calls `updateCard(cached)`. If
	* that send only got queued, the cached id is a placeholder; the flush swaps
	* in the real id here rather than leaving the caller holding a dead one.
	* Keyed by placeholder because the caller only knows the placeholder.
	*/
	const pendingDeliveries = /* @__PURE__ */ new Map();
	/**
	* Queue one chat-facing send and return the placeholder result for it.
	*
	* The counter, not `queue.length`: the length shrinks as the queue drains, so
	* two different queued sends would otherwise hand out the same id.
	* @param kind - which transport call was deferred.
	* @param to - target chat.
	* @param input - the deferred call's argument.
	* @param opts - the deferred call's options.
	* @returns a result whose `messageId` is a recognisable placeholder.
	*/
	const enqueueDelivery = (kind, to, input, opts) => {
		queueSeq += 1;
		const placeholderId = `${UNDELIVERED_ID_PREFIX}${queueSeq}`;
		queue.push({
			kind,
			to,
			input,
			...opts === void 0 ? {} : { opts },
			placeholderId
		});
		return { messageId: placeholderId };
	};
	const enqueueUpdate = (messageId, card) => {
		queue.push({
			kind: "updateCard",
			messageId,
			card
		});
	};
	/** Resolve after `ms`; a no-op for a non-positive gap. */
	const sleep = (ms) => ms <= 0 ? Promise.resolve() : new Promise((resolve) => {
		setTimeout(resolve, ms);
	});
	const clearRetry = () => {
		if (retryTimer === void 0) return;
		clearTimeout(retryTimer);
		retryTimer = void 0;
	};
	/**
	* Arm the timer that drains a queue a rate limit left behind.
	*
	* Flushing only on reconnect is what parked a burst of workflow progress for
	* most of a night: the socket never dropped, so nothing ever asked the queue
	* to drain. A live queue now retries on a backoff of its own.
	* @returns the delay armed, or 0 when a retry was already pending.
	*/
	const scheduleRetry = () => {
		if (!live || retryTimer !== void 0 || queue.length === 0) return 0;
		const delay = retryDelayMs;
		retryDelayMs = Math.min(retryDelayMs * 2, retryMaxMs);
		retryTimer = setTimeout(() => {
			retryTimer = void 0;
			flush().catch(onFlushFailure);
		}, delay);
		retryTimer.unref?.();
		return delay;
	};
	const flush = async () => {
		if (!live || flushing !== void 0 || queue.length === 0) return;
		flushing = (async () => {
			const batch = queue;
			queue = [];
			notify(`dsh-lark-bridge: replaying ${batch.length} queued message(s)`);
			for (let index = 0; index < batch.length; index += 1) {
				const call = batch[index];
				if (!live) {
					queue = batch.slice(index).concat(queue);
					return;
				}
				if (index > 0) await sleep(minGapMs);
				try {
					switch (call.kind) {
						case "send":
						case "stream": {
							const result = call.kind === "send" ? await port.send(call.to, call.input, call.opts) : await port.stream(call.to, call.input, call.opts);
							const placeholderId = call.placeholderId;
							if (placeholderId !== void 0) {
								const waiter = pendingDeliveries.get(placeholderId);
								pendingDeliveries.delete(placeholderId);
								waiter?.(result.messageId);
							}
							break;
						}
						case "updateCard":
							if (isUndeliveredId(call.messageId)) {
								notify(`dsh-lark-bridge: dropping card update for undelivered id ${call.messageId}`);
								break;
							}
							await port.updateCard(call.messageId, call.card);
					}
				} catch (error) {
					if (call.kind !== "updateCard" && isPermanentSendFailure(error)) {
						const detail = error instanceof Error ? error.message : String(error);
						notify(`dsh-lark-bridge: dropping undeliverable queued ${call.kind}: ${detail}`);
						continue;
					}
					if (isRateLimitFailure(error)) {
						queue = batch.slice(index).concat(queue);
						const delay = scheduleRetry();
						notify(delay > 0 ? `dsh-lark-bridge: paced ${queue.length} queued message(s); next retry in ${delay}ms` : `dsh-lark-bridge: paced ${queue.length} queued message(s); retry already pending`);
						return;
					}
					onFlushFailure(error);
					queue.push(call);
				}
			}
			retryDelayMs = retryBaseMs;
			clearRetry();
			if (queue.length > 0) scheduleRetry();
		})().finally(() => {
			flushing = void 0;
		});
		await flushing;
	};
	/**
	* Learn the real message id once a queued send is finally delivered.
	*
	* Callers that cache an id and edit that message later should either register
	* here (the cache is repaired on delivery) or skip the edit while
	* {@link isUndeliveredId} is true. Withdrawal is per placeholder, so several
	* waiters on one placeholder all get told.
	* @param messageId - the id returned by `send`/`stream`.
	* @param callback - receives the real id when delivery succeeds.
	*/
	const whenDelivered = (messageId, callback) => {
		if (!isUndeliveredId(messageId)) return;
		const existing = pendingDeliveries.get(messageId);
		pendingDeliveries.set(messageId, existing === void 0 ? callback : (realId) => {
			existing(realId);
			callback(realId);
		});
	};
	return {
		...bindPortMethods(port),
		async send(to, input, opts) {
			if (!live) return enqueueDelivery("send", to, input, opts);
			try {
				return await port.send(to, input, opts);
			} catch (error) {
				if (isPermanentSendFailure(error)) throw error;
				onFlushFailure(error);
				const queued = enqueueDelivery("send", to, input, opts);
				scheduleRetry();
				return queued;
			}
		},
		async stream(to, input, opts) {
			if (!live) return enqueueDelivery("stream", to, input, opts);
			try {
				return await port.stream(to, input, opts);
			} catch (error) {
				if (isPermanentSendFailure(error)) throw error;
				onFlushFailure(error);
				const queued = enqueueDelivery("stream", to, input, opts);
				scheduleRetry();
				return queued;
			}
		},
		async updateCard(messageId, card) {
			if (isUndeliveredId(messageId)) {
				notify(`dsh-lark-bridge: skipping card update for undelivered id ${messageId}`);
				return;
			}
			if (!live) {
				enqueueUpdate(messageId, card);
				return;
			}
			try {
				await port.updateCard(messageId, card);
			} catch (error) {
				onFlushFailure(error);
				enqueueUpdate(messageId, card);
				scheduleRetry();
			}
		},
		whenDelivered,
		setConnected(next) {
			live = next;
			if (next) flush().catch(onFlushFailure);
			else clearRetry();
		},
		dispose() {
			live = false;
			clearRetry();
			queue = [];
			pendingDeliveries.clear();
		},
		pending: () => queue.length
	};
}
/**
* Copy a transport's methods onto a plain object with `this` bound to the
* transport. A plain spread (`{ ...port }`) copies only own enumerable fields
* — a class instance (LarkChannel) keeps every method on the prototype, so
* the spread result has NO `connect`, `send`, or `on`, and the bridge would
* call `undefined` and die on the first connection. Binding keeps the
* prototype methods callable without losing the instance state they read.
* @param port - the transport surface to copy.
* @returns own fields plus every method bound to the original port.
*/
function bindPortMethods(port) {
	const copy = {};
	for (const key of Object.keys(port)) {
		const value = port[key];
		copy[key] = typeof value === "function" ? value.bind(port) : value;
	}
	for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(port))) {
		if (key === "constructor") continue;
		const value = port[key];
		if (typeof value === "function") copy[key] = value.bind(port);
	}
	return copy;
}
//#endregion
//#region lib/types/files.js
/**
* File delivery: the `send_file` tool the bridge registers on every chat
* agent, and the delivery helper it calls.
*
* The host session event stream carries no file payloads — a tool result is
* text, a path is not an artifact the channel knows about. So the channel
* exposes its own tool: an agent that produced a report, spreadsheet, or
* image calls `send_file(path)` and the bridge uploads that file to the
* Feishu chat as a real attachment. The agent learns the outcome in its
* result, and the human gets a clickable file in the chat it is already
* watching.
* @module dsh-lark-bridge/files
*/
/** The `send_file` tool the bridge registers on chat agents. */
const SEND_FILE_TOOL_NAME = "send_file";
/**
* The kind a file is delivered in, read from its extension.
*
* Only the containers the transport can actually carry in kind count as audio
* or video: it declares every such upload as an `opus` or `mp4` container and
* reads the duration out of an Ogg or MP4 stream, refusing the send when it
* finds neither. An mp3 named as a voice note therefore fails at upload, while
* a file attachment always arrives — so everything outside those two containers
* is a file. The extension is the only signal the model does not have to be
* taught, and an unknown one reads as a file, the shape that always works.
* @param fileName - the file's name.
* @returns the kind to deliver it in.
*/
function sendFileKindFor(fileName) {
	const ext = extensionOf(fileName);
	if (AUDIO_EXTENSIONS.has(ext)) return "audio";
	if (VIDEO_EXTENSIONS.has(ext)) return "video";
	if (IMAGE_EXTENSIONS.has(ext)) return "image";
	return "file";
}
/** A name's lowercased extension, without the dot. */
function extensionOf(fileName) {
	return fileName.slice(fileName.lastIndexOf(".") + 1).toLowerCase();
}
/** Extensions delivered as a voice note: Ogg containers, the only ones it can time. */
const AUDIO_EXTENSIONS = /* @__PURE__ */ new Set(["ogg", "opus"]);
/** Extensions delivered as a video: MP4 containers, the only ones it can time. */
const VIDEO_EXTENSIONS = /* @__PURE__ */ new Set(["mp4", "m4v"]);
/** Extensions delivered as an image; image upload needs no duration. */
const IMAGE_EXTENSIONS = /* @__PURE__ */ new Set([
	"png",
	"jpg",
	"jpeg",
	"gif",
	"webp",
	"bmp"
]);
/**
* Extensions that name a recording whose container the transport cannot carry.
* They arrive as files, and the caller is told so: a send that would have failed
* at upload must not look like a voice note that went out.
*/
const AUDIO_SHAPED_EXTENSIONS = /* @__PURE__ */ new Set([
	"mp3",
	"wav",
	"m4a",
	"aac",
	"flac",
	"amr"
]);
/** Extensions that name a clip whose container the transport cannot carry. */
const VIDEO_SHAPED_EXTENSIONS = /* @__PURE__ */ new Set([
	"mov",
	"mkv",
	"webm",
	"avi"
]);
/** Model-facing content renderer for the tool's canonical result. */
function renderSendFileResult(args, value) {
	if (value.ok && value.fileName !== void 0) {
		const sent = `已发送文件 \`${value.fileName}\` 到当前聊天。`;
		return [{
			type: "text",
			text: value.note === void 0 ? sent : `${sent}${value.note}`
		}];
	}
	return [{
		type: "text",
		text: `文件发送失败：${value.error ?? "未知错误"}`
	}];
}
/** Presentation title for one pending call, for the call log/card header. */
function presentSendFileCall(args) {
	const path = args.path;
	return { title: `发送文件 ${typeof path === "string" ? path : ""}`.trimEnd() };
}
/**
* The tool definition to register on one chat agent's scope. The factory
* captures the bridge's delivery capability so the tool can reach the chat
* the agent belongs to.
* @param capability - the bridge's file delivery hook.
* @returns a dsh `ToolDefinition`-shaped registration.
*/
function createSendFileTool(capability) {
	return {
		name: SEND_FILE_TOOL_NAME,
		description: "Send one file from the workspace as an attachment in the current chat. Use it to deliver finished artifacts to the human: HTML reports, PDFs, spreadsheets, images, logs. The human can open or download the file directly from the chat. Pass an absolute path, or a path relative to the workspace root. A recording or a clip plays in place only in a container the chat can carry — ogg or opus for a voice note, mp4 or m4v for a video. Every other media format (mp3, wav, m4a, aac, flac, amr, mov, mkv, webm, avi) arrives as a file attachment, and the result says when that happened.",
		parameters: {
			type: "object",
			properties: {
				path: {
					type: "string",
					description: "Absolute or workspace-relative path of the file to send"
				},
				caption: {
					type: "string",
					description: "Optional short caption delivered with the file"
				},
				kind: {
					type: "string",
					enum: [
						"file",
						"image",
						"audio",
						"video"
					],
					description: "How to deliver it. Omit it and the extension decides: an ogg or opus recording arrives as a voice note, an mp4 or m4v clip as a video, an image as an image, everything else as a file. Naming a kind can narrow the shape (ask for a file or an image) but cannot widen it: a format the chat cannot carry in kind always arrives as a file, and the result says so."
				}
			},
			required: ["path"]
		},
		output: {
			schema: {
				type: "object",
				properties: {
					ok: { type: "boolean" },
					fileName: { type: "string" },
					note: { type: "string" },
					error: { type: "string" }
				},
				additionalProperties: false
			},
			render: renderSendFileResult,
			presentationMeta: presentSendFileCall
		},
		async execute(args, exec) {
			const parsed = args;
			const sessionId = exec.agent?.session?.id;
			if (sessionId === void 0) return {
				ok: false,
				error: "无法确定所属会话"
			};
			try {
				const delivered = await capability.deliverBySession(sessionId, parsed);
				return delivered.note === void 0 ? {
					ok: true,
					fileName: delivered.fileName
				} : {
					ok: true,
					fileName: delivered.fileName,
					note: delivered.note
				};
			} catch (error) {
				return {
					ok: false,
					error: error instanceof Error ? error.message : String(error)
				};
			}
		}
	};
}
/** Model-facing name of each shape that needs a container. */
const MEDIA_LABEL = {
	audio: "语音",
	video: "视频"
};
/** The one container per shape the transport can carry. */
const MEDIA_CONTAINERS = {
	audio: "ogg/opus",
	video: "mp4/m4v"
};
/** How long a probe may take before the file is delivered as a plain attachment. */
const FFPROBE_TIMEOUT_MS = 8e3;
const execFileAsync = promisify(execFile);
/**
* Measure one file's duration in milliseconds, without making `ffprobe` a
* dependency: the transport times an Ogg or MP4 container itself, so a machine
* without the tool still sends those two in kind. What it cannot do is time a
* payload its parser trips over, which is why a failed measurement is reported
* rather than guessed.
* @param path - the file to measure.
* @returns the duration, or why there is none.
*/
async function probeDurationMs(path) {
	try {
		const { stdout } = await execFileAsync("ffprobe", [
			"-v",
			"error",
			"-show_entries",
			"format=duration",
			"-of",
			"csv=p=0",
			path
		], { timeout: FFPROBE_TIMEOUT_MS });
		const seconds = Number.parseFloat(stdout.trim());
		if (!Number.isFinite(seconds) || seconds <= 0) return { state: "failed" };
		return {
			state: "measured",
			ms: Math.round(seconds * 1e3)
		};
	} catch (error) {
		return error.code === "ENOENT" ? { state: "no-tool" } : { state: "failed" };
	}
}
/**
* Decide the shape of one delivery, measuring a duration where the transport
* needs one.
*
* A named kind can narrow the shape (a file always arrives) but never widen it:
* the transport declares a voice note as an `opus` container and a video as
* `mp4`, and rejects the send when it cannot time the payload — so asking for
* audio on an mp3 is a send that would fail, and a file attachment plus a note
* is the honest alternative.
* @param fileName - the delivered file's base name.
* @param asked - the caller's `kind`, when it named one.
* @param path - absolute path, for measuring.
* @param measure - the duration measurement to use.
*/
async function planDelivery(fileName, asked, path, measure) {
	if (asked === "file" || asked === "image") return { kind: asked };
	const deliverable = sendFileKindFor(fileName);
	const wanted = asked ?? claimedMediaKind(fileName) ?? deliverable;
	if (wanted === "file" || wanted === "image") return { kind: wanted };
	if (deliverable !== wanted) return {
		kind: "file",
		note: `${MEDIA_LABEL[wanted]}仅支持 ${MEDIA_CONTAINERS[wanted]} 容器，该文件已作为文件发送。`
	};
	const measured = await measure(path);
	if (measured.state === "failed") return {
		kind: "file",
		note: `读不出该文件的时长，${MEDIA_LABEL[wanted]}无法定时发送，已作为文件发送。`
	};
	return measured.state === "measured" ? {
		kind: wanted,
		duration: measured.ms
	} : { kind: wanted };
}
/** The media shape a name claims, whether or not the transport can carry it. */
function claimedMediaKind(fileName) {
	const ext = extensionOf(fileName);
	if (AUDIO_SHAPED_EXTENSIONS.has(ext)) return "audio";
	if (VIDEO_SHAPED_EXTENSIONS.has(ext)) return "video";
}
/**
* The line the chat gets when a delivery is refused.
*
* The tool result carries the error to the model, and the log carries it to the
* operator — but the person who asked for the file is looking at the chat, and
* without this line they see nothing at all. Silence there reads as "the agent
* forgot", which is the wrong fix to go looking for.
* @param fileName - the file that did not go out.
* @param detail - the transport's own message.
* @returns the notice to send into the chat.
*/
function sendFailureNotice(fileName, detail) {
	return `⚠️ 没有发出去：\`${fileName}\`\n\n${detail}${detail.includes("allowedFileDirs") || detail.includes("outside allowed directories") ? "\n\n本地文件要发出去，得让部署配置里的 `outbound.allowedFileDirs` 包含它所在的目录。" : ""}`;
}
/**
* Deliver a file to a chat through the outbound transport. Resolves with the
* delivered file name, or rejects with a message the tool turns into a result.
*
* The media goes first and the caption second. The other order was a trap: the
* caption is a message of its own (a union `SendInput` cannot carry both), so a
* media send the transport refuses — a path outside `outbound.allowedFileDirs`
* is the usual one — left the chat holding a friendly line about a file that
* never arrived. Sending media first means a failure has nothing to contradict
* it, and the chat gets an explicit notice instead of a dangling caption.
* @param port - the outbound transport (replay-wrapped by the bridge).
* @param chatId - the target chat.
* @param cwd - workspace root, for resolving relative paths.
* @param args - the parsed tool arguments.
* @param measure - duration measurement for a voice note or a video; defaults to `ffprobe`.
*/
async function deliverFile(port, chatId, cwd, args, measure = probeDurationMs) {
	const absolute = resolve(cwd, args.path);
	if (!(await promises.stat(absolute).catch((error) => {
		throw new Error(`文件不存在或不可读：${args.path}（${error instanceof Error ? error.message : String(error)}）`);
	})).isFile()) throw new Error(`不是文件：${args.path}`);
	const fileName = absolute.split(/[\\/]/).pop() ?? "file";
	const caption = args.caption;
	const delivery = await planDelivery(fileName, args.kind, absolute, measure);
	const duration = delivery.duration;
	const input = delivery.kind === "image" ? { image: { source: absolute } } : delivery.kind === "audio" ? { audio: duration === void 0 ? { source: absolute } : {
		source: absolute,
		duration
	} } : delivery.kind === "video" ? { video: duration === void 0 ? { source: absolute } : {
		source: absolute,
		duration
	} } : { file: {
		source: absolute,
		fileName
	} };
	let deliveredId;
	try {
		deliveredId = (await port.send(chatId, input)).messageId;
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		await port.send(chatId, { markdown: sendFailureNotice(fileName, detail) }).catch(() => void 0);
		throw new Error(`发送失败：${fileName}（${detail}）`);
	}
	if (isUndeliveredId(deliveredId)) return {
		fileName,
		note: "\n\n连接中断，文件已排队，恢复连接后补发。"
	};
	if (caption !== void 0 && caption !== "") await port.send(chatId, { markdown: caption }).catch(() => void 0);
	return delivery.note === void 0 ? { fileName } : {
		fileName,
		note: delivery.note
	};
}
/** Inbound resource kinds the bridge persists, with their note flavour. */
const INBOUND_KINDS = {
	file: {
		label: "文件",
		icon: "📎"
	},
	audio: {
		label: "语音",
		icon: "🎤"
	},
	video: {
		label: "视频",
		icon: "🎬"
	},
	sticker: {
		label: "贴纸",
		icon: "🏷️"
	}
};
/**
* Whether a path is already taken.
*
* The synchronous form of this question blocks the event loop for the length of
* a `stat`, which on a Windows-bridged workspace is a round trip to the host —
* and this is asked on the inbound message path. Any error answers "not taken",
* the same reading the synchronous form gave.
* @param path - the candidate destination.
*/
async function pathTaken(path) {
	try {
		await promises.access(path);
		return true;
	} catch {
		return false;
	}
}
/**
* Names this process has already handed out, so two arrivals that carry the
* same file name cannot both be told "that one is free".
*
* The check on disk and the write that follows are separated by an await —
* the write is asynchronous on purpose, so the event loop runs other work in
* between. Two messages carrying the same name therefore both see the file
* as absent and both write to it, and the second one overwrites the first.
* Remembering the name here closes that window: the second arrival is told
* to use the next one.
*/
const handedOut = /* @__PURE__ */ new Set();
/** A destination that does not overwrite an earlier arrival with the same name. */
async function uniqueDest(base) {
	const claim = async (candidate) => {
		if (handedOut.has(candidate)) return false;
		handedOut.add(candidate);
		if (await pathTaken(candidate)) {
			handedOut.delete(candidate);
			return false;
		}
		return true;
	};
	if (await claim(base)) return base;
	const dot = base.lastIndexOf(".");
	const cut = dot > base.lastIndexOf("/") ? dot : base.length;
	const stem = base.slice(0, cut);
	const ext = base.slice(cut);
	for (let n = 2;; n += 1) {
		const candidate = `${stem}-${n}${ext}`;
		if (await claim(candidate)) return candidate;
	}
}
/**
* Download and save non-image resources from one chat message into the agent's
* workspace so the agent can read them with its own tools. Audio, video and
* stickers ride the same download path (`type: 'file'` — the SDK fetches any
* non-image resource by key); before this they were dropped silently and the
* model only ever saw a placeholder tag.
*/
async function saveInboundFiles(msg, download, workDir) {
	const files = msg.resources.filter((r) => Object.hasOwn(INBOUND_KINDS, r.type));
	if (files.length === 0) return {
		notes: [],
		paths: []
	};
	const notes = [];
	const paths = [];
	for (const file of files) {
		const flavour = INBOUND_KINDS[file.type];
		const cleaned = (file.fileName || `${file.type}_${file.fileKey.slice(0, 12)}`).replace(/[/\\]/g, "_").replace(/[\u0000-\u001f\u007f]/g, "_");
		try {
			const dest = await uniqueDest(join(workDir, cleaned));
			const { buffer } = await download(msg.messageId, file.fileKey, "file");
			await promises.writeFile(dest, buffer);
			paths.push(dest);
			const savedName = dest.split(/[/\\]/).pop() ?? cleaned;
			notes.push(`${flavour.icon} 用户发送了${flavour.label}「${savedName}」，已保存到工作区`);
		} catch (e) {
			notes.push(`${flavour.icon} ${flavour.label} ${cleaned} 保存失败：${String(e).slice(0, 80)}`);
		}
	}
	return {
		notes,
		paths
	};
}
//#endregion
//#region lib/types/slash-panel.js
/**
* The bot's native slash-command panel. Feishu shows a chooser when a user
* types `/`, built from commands registered on the APP rather than sent in a
* message, so a chat only discovers what this channel accepts if the panel is
* kept in step with it.
*
* The sync reconciles: it creates what the panel is missing and removes what
* this channel no longer offers. An additive-only sync was tried first, on the
* reasoning that the panel belongs to the app and a human might have curated
* it. Drift turned out to be the real cost — a command removed from the channel
* stayed in the menu and answered "unknown command" for everyone who picked it
* — while a deployment that does curate its own menu has `syncSlashCommands`
* to turn this off.
* @module dsh-lark-bridge/slash-panel
*/
/**
* Make the panel offer exactly what this channel accepts.
* @param port - the panel operations.
* @param desired - what this channel accepts.
* @param notify - operator console line.
* @returns the names added and removed.
*/
async function syncSlashPanel(port, desired, notify) {
	let existing;
	try {
		existing = await port.listSlashCommands();
	} catch (error) {
		notify(`dsh-lark-bridge: slash-command panel not synced: ${error instanceof Error ? error.message : String(error)}`);
		return {
			added: [],
			removed: []
		};
	}
	const known = new Map(existing.map((entry) => [entry.command, entry.commandId]));
	const wanted = new Map(desired.map((command) => [command.name, command.description]));
	const added = [];
	const removed = [];
	for (const command of desired) {
		const existingId = known.get(command.name);
		if (existingId === void 0) {
			try {
				await port.createSlashCommand(command.name, command.description);
				added.push(command.name);
			} catch (error) {
				notify(`dsh-lark-bridge: could not register /${command.name}: ${error instanceof Error ? error.message : String(error)}`);
			}
			continue;
		}
		const previous = existing.find((entry) => entry.command === command.name);
		if (previous?.description !== void 0 && previous.description !== command.description) try {
			await port.deleteSlashCommand(existingId);
			await port.createSlashCommand(command.name, command.description);
			added.push(command.name);
		} catch (error) {
			notify(`dsh-lark-bridge: could not refresh /${command.name}: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
	for (const entry of existing) {
		if (wanted.has(entry.command)) continue;
		try {
			await port.deleteSlashCommand(entry.commandId);
			removed.push(entry.command);
		} catch (error) {
			notify(`dsh-lark-bridge: could not remove /${entry.command}: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
	return {
		added,
		removed
	};
}
//#endregion
//#region lib/types/session-rotation.js
/**
* Session rotations: `/new` moves a conversation to a fresh session while the
* previous one stays stored. The mapping must survive a restart, so the store
* keeps `conversationKey → current session id` in the harness home; a
* conversation with no recorded rotation resolves to its original, derived id.
* @module dsh-lark-bridge/session-rotation
*/
/**
* The harness home the rotation file lives in: `DSH_HOME` when set, else
* `~/.dsh`. Local on purpose — a rotation names an id on this machine.
* @param home - override for tests.
* @returns the directory path (not created here).
*/
function rotationHome(home) {
	return home ?? process.env.DSH_HOME ?? path.join(process.env.HOME ?? homedir(), ".dsh");
}
/**
* Path of the rotation file.
* @param home - override for tests.
* @returns the file path.
*/
function rotationPath(home) {
	return path.join(rotationHome(home), "session-rotation.json");
}
/**
* The next rotated session id for one conversation: the derived id plus a
* sortable stamp and a random tail, so every rotation is a fresh id (two
* /new in the same millisecond must not collide) and the original stays
* addressable for history lookups.
* @param baseSessionId - the conversation's derived id (from `sessionIdFor`).
* @param now - clock override for tests.
* @param suffix - randomness override for tests.
* @returns the new session id.
*/
function rotatedSessionId(baseSessionId, now = Date.now(), suffix = randomUUID().replaceAll("-", "").slice(0, 4)) {
	return `${baseSessionId}:r${now.toString(36)}${suffix}`;
}
/** The stamp-plus-tail a rotation appends, so {@link baseSessionIdOf} can strip it. */
const ROTATION_SUFFIX = /:r[0-9a-z]+$/;
/**
* The conversation id a session id was derived from: the inverse of
* {@link rotatedSessionId} for the ids it produces, and the identity for every
* other id.
*
* `/new` creates the rotated id, but anything keyed by the conversation — the
* per-chat cwd binding, for one — was registered under the BASE id before the
* rotation. Callers that only ever see the session id need this to find it.
* @param sessionId - any session id.
* @returns the base id, or the input when it carries no rotation suffix.
*/
function baseSessionIdOf(sessionId) {
	const suffix = ROTATION_SUFFIX.exec(sessionId)?.[0];
	return suffix === void 0 ? sessionId : sessionId.slice(0, -suffix.length);
}
/**
* A JSON-backed {@link RotationStore}, cached in memory. A missing or
* unparsable file reads as "no rotations"; writes go through a rename so a
* crash mid-write cannot truncate the map.
* @param home - override for tests.
* @returns the store.
*/
function createRotationStore(home) {
	const file = rotationPath(home);
	let map;
	const load = () => {
		if (map !== void 0) return map;
		try {
			const parsed = JSON.parse(readFileSync(file, "utf8"));
			map = typeof parsed === "object" && parsed !== null ? { ...parsed } : {};
		} catch {
			map = {};
		}
		return map;
	};
	return {
		current(key) {
			const id = load()[key];
			return typeof id === "string" && id !== "" ? id : void 0;
		},
		record(key, sessionId) {
			const next = {
				...load(),
				[key]: sessionId
			};
			map = next;
			try {
				mkdirSync(path.dirname(file), { recursive: true });
				const tmp = `${file}.tmp`;
				writeFileSync(tmp, JSON.stringify(next), "utf8");
				renameSync(tmp, file);
				return true;
			} catch {
				return false;
			}
		}
	};
}
//#endregion
//#region lib/types/session.js
/**
* Durable, scope-aware conversation sessions. One conversation facet — the
* whole chat, one topic thread, or one sender inside a chat — owns exactly one
* agent session whose id is derived from that facet alone, so a restarted
* process reaches the conversation's stored session instead of starting it over
* and a topic group no longer funnels every thread into one agent.
* @module dsh-lark-bridge/session
*/
/**
* Marks a session id as this channel's, in the host agent registry and in the
* on-disk session log. Stable: changing it orphans every stored conversation.
*/
const SESSION_PREFIX = "feishu-";
/** Separator between a conversation key's facets; absent from Feishu open ids. */
const FACET_SEPARATOR$1 = ":";
/**
* Render a handled failure as one operator-readable detail.
* @param error - the rejection value, which need not be an `Error`.
* @returns the message, or the stringified value for a non-error rejection.
*/
function failureDetail(error) {
	return error instanceof Error ? error.message : String(error);
}
/**
* Error names the host's session-persistence seam gives a stored session that
* is THERE but cannot be opened. Matched by name, never by import: this
* package builds without the host's persistence packages (the same reason
* `host.ts` keeps structural copies), so `instanceof` is unavailable — while
* `name` is a string literal each host class sets in its constructor, which
* survives bundling and realm boundaries alike.
*/
const CORRUPT_LOG_NAME = "SessionPersistenceCorruptionError";
const UNREADABLE_FORMAT_NAME = "SessionFormatUnsupportedError";
const SESSION_EXISTS_NAME = "SessionAlreadyExistsError";
const SESSION_ABSENT_NAME = "SessionPersistenceNotFoundError";
/**
* Message fragments that name those same refusals for a rejection whose class
* was lost on the way up. Each is phrasing only these refusals produce.
*/
const CORRUPT_LOG_PHRASES = [
	"stored log is corrupt",
	"corrupt session log",
	"failed validation:"
];
const UNREADABLE_FORMAT_PHRASES = [
	"unknown to this harness",
	"upgrade the harness",
	"log format v"
];
/**
* The host refuses to LIST its sessions when one id turns up under two project
* directories: `/switch` (or `/ws use`) points a chat at a new cwd, and the
* session derived for that chat is then created there while the original copy
* stays in the old cwd. Nothing about the log is damaged — the same id simply
* exists twice — but the host's listing throws, so every boot reports it and
* no conversation on that id can be opened.
*/
const DUPLICATE_LOG_PHRASES = ["appears in multiple project directories"];
const DUPLICATE_LOG_CLASS = "duplicate";
/**
* Every class name and message reachable from one rejection, outermost first.
* The host wraps a parse failure in the error it classifies (an
* `AggregateError` carries several), so the record that failed — and the line
* number that names it — only exists one link down.
* @param error - the rejection value.
* @returns the names and messages found, in breadth-first order.
*/
function errorChain(error) {
	const names = [];
	const messages = [];
	const seen = /* @__PURE__ */ new Set();
	const queue = [error];
	while (queue.length > 0 && seen.size < 8) {
		const current = queue.shift();
		if (current === void 0 || current === null || seen.has(current)) continue;
		seen.add(current);
		if (typeof current === "string") messages.push(current);
		else if (current instanceof Error) {
			names.push(current.name);
			messages.push(current.message);
			const { cause, errors } = current;
			if (cause !== void 0 && cause !== null) queue.push(cause);
			if (Array.isArray(errors)) queue.push(...errors);
		}
	}
	return {
		names,
		messages
	};
}
/**
* Classify one rejection that proves a stored session exists.
* @param error - the rejection value.
* @returns the failure class, or undefined when the rejection says nothing
* about a stored session — a conversation never served here, a permission
* error, a cancellation.
*/
function classifyArchive(error) {
	const { names, messages } = errorChain(error);
	const text = messages.join("\n");
	if (names.includes(CORRUPT_LOG_NAME) || CORRUPT_LOG_PHRASES.some((phrase) => text.includes(phrase))) return "corrupt";
	if (names.includes(UNREADABLE_FORMAT_NAME) || UNREADABLE_FORMAT_PHRASES.some((phrase) => text.includes(phrase))) return "format";
	if (DUPLICATE_LOG_PHRASES.some((phrase) => text.includes(phrase))) return DUPLICATE_LOG_CLASS;
}
/**
* Whether one rejection is the host's "no stored session under this id".
* @param error - the rejection value.
* @returns true when nothing is stored there.
*/
function isAbsentSession(error) {
	const { names, messages } = errorChain(error);
	return names.includes(SESSION_ABSENT_NAME) || messages.some((message) => message.endsWith("not found"));
}
/**
* Whether one rejection is the host's "this id is taken".
* @param error - the rejection value.
* @returns true when a stored session already owns the id.
*/
function isExistingSession(error) {
	const { names, messages } = errorChain(error);
	return names.includes(SESSION_EXISTS_NAME) || messages.some((message) => message.includes("already exists"));
}
/**
* The one line a chat reads when its stored session cannot be opened: what
* broke, where, and what this conversation does about it. The failing record
* is read from the innermost link, which names the row; the outer links only
* repeat the session id and a raw-log path the human cannot act on.
* @param failure - the recognised class of refusal.
* @param error - the rejection that named it.
* @returns one Chinese paragraph, ready to be shown as the chat's error.
*/
function archiveNotice(failure, error) {
	const { messages } = errorChain(error);
	const line = /line (\d+)/.exec(messages.join(" "))?.[1];
	let detail = (messages.at(-1) ?? "").replace(/\(raw log: [^)]*\)/g, "").replace(/^session "[^"]*"[:：]?\s*/, "").replace(/^corrupt session log:\s*/, "").replace(/^stored (session|log)[^:]*:\s*/, "").trim();
	if (line !== void 0) detail = detail.replace(new RegExp(`^.*?line ${line}[:：]\\s*`), "");
	if (detail.length > 180) detail = `${detail.slice(0, 179)}…`;
	if (failure === "duplicate") return "这个聊天换过工作目录，同一个会话编号在两处各存了一份，宿主不肯列出来。已经换到一个新会话继续，旧的两份原样保留、没动过；把刚才的话再发一次就行。";
	return `${failure === "corrupt" ? "会话存档损坏" : failure === "format" ? "会话存档是当前版本读不了的格式，可能由更新版本的 harness 写成" : "会话存档存在但打不开"}${detail === "" ? "" : `（${line === void 0 ? "" : `第 ${line} 行：`}${detail}）`}。旧存档原样保留、没动过；下一条消息会自动开一个新会话，请把刚才的话再发一次。`;
}
/**
* Persist one resume rejection where an operator can still read it after the
* chat has forgotten it. Diagnostics must never mask the original failure.
* @param key - the conversation key whose session failed to resume.
* @param error - the rejection value.
*/
function recordResumeFailure(key, error) {
	try {
		appendFileSync("/tmp/dsh-session-crash.log", `[${(/* @__PURE__ */ new Date()).toISOString()}] resume ${key}\n${error instanceof Error ? error.stack ?? error.message : String(error)}\n\n`);
	} catch {}
}
/**
* Derive the stable conversation key one session owns. Pure: the same
* conversation facet yields the same key in every process.
* @param scope - the facet a session is bound to.
* @param msg - normalized inbound chat message.
* @returns the conversation key.
* @throws {Error} when `scope` is outside {@link SessionScope}.
*/
function conversationKey(scope, msg) {
	switch (scope) {
		case "chat": return msg.chatId;
		case "chat-thread": return msg.threadId === void 0 ? msg.chatId : `${msg.chatId}${FACET_SEPARATOR$1}${msg.threadId}`;
		case "chat-sender": return `${msg.chatId}${FACET_SEPARATOR$1}${msg.senderId}`;
		default: throw new Error(`dsh-lark-bridge: unknown session scope ${String(scope)}`);
	}
}
/**
* Brand a conversation key as the session id that owns it. Concatenation only,
* so the mapping is injective by construction: two conversations can never
* share one session, and one conversation resolves to the same durable session
* on every boot.
* @param key - a conversation key from {@link conversationKey}.
* @returns the session id to look up, resume, or create.
*/
function sessionIdFor(key) {
	return `${SESSION_PREFIX}${key}`;
}
/**
* Get, resume, or create the agent bound to one conversation key, deduplicated
* per key so a burst of messages cannot race two sessions into existence.
* Bindings live until {@link ConversationSessions.close}, which disposes every
* agent this store owns.
*
* A conversation whose stored session exists but cannot be opened is moved to
* a fresh session instead of being left unreachable — see {@link reach}.
*/
var ConversationSessions = class {
	scope;
	ladder;
	rotation;
	onRetire;
	/** Resolved sessions by conversation key. */
	opened = /* @__PURE__ */ new Map();
	/** Conversation key per live session id, in binding order. */
	keys = /* @__PURE__ */ new Map();
	/** Acquisitions still walking the ladder, joined by concurrent messages. */
	opening = /* @__PURE__ */ new Map();
	/**
	* Conversation key → the session id it moved to, for a rotation record that
	* never reached disk. This is what keeps a move a move after a failed write.
	*/
	revived = /* @__PURE__ */ new Map();
	closed = false;
	/**
	* @param scope - the conversation facet every session is keyed by.
	* @param ladder - the host operations to walk.
	*/
	/** Rotations in flight, per conversation: a message landing mid-rotate
	* must wait for it, or it would bind the session being disposed. */
	rotating = /* @__PURE__ */ new Map();
	/**
	* @param scope - the conversation facet every session is keyed by.
	* @param ladder - the host operations to walk.
	* @param rotation - where a rotated id is recorded, when the host supplies one.
	* @param onRetire - told once per session that stops serving its conversation.
	*/
	constructor(scope, ladder, rotation, onRetire) {
		this.scope = scope;
		this.ladder = ladder;
		this.rotation = rotation;
		this.onRetire = onRetire;
	}
	/** Session ids currently bound, in insertion order. */
	get sessionIds() {
		return [...this.keys.keys()];
	}
	/**
	* The conversation key a live session id serves.
	* @param sessionId - a session id, as carried by a host session event.
	* @returns the key, or undefined when this store does not drive the session.
	*/
	keyOf(sessionId) {
		return this.keys.get(sessionId);
	}
	/**
	* Resolve the agent for one inbound message.
	* @param msg - normalized inbound chat message.
	* @returns the bound session, the same object for every later message of its key.
	* @throws {Error} when this store is closed, or when no ladder rung yielded an
	* agent — including a stored session this build cannot open, whose message is
	* the reason the chat should read (the conversation has then already been
	* moved off that session, so the next message works).
	*/
	async acquire(msg) {
		if (this.closed) throw new Error("dsh-lark-bridge: sessions are closed");
		const key = conversationKey(this.scope, msg);
		const inFlight = this.rotating.get(key);
		if (inFlight !== void 0) await inFlight.catch(() => {});
		const bound = this.opened.get(key);
		if (bound !== void 0) return bound;
		let opening = this.opening.get(key);
		if (opening === void 0) {
			opening = this.bind(key);
			this.opening.set(key, opening);
			opening.catch(() => {
				this.opening.delete(key);
			});
		}
		return opening;
	}
	/**
	* Ensure a live agent for one conversation key, walking the full ladder
	* (live → resume → create, with archive quarantine) exactly as an inbound
	* message would — but without needing a message.
	*
	* 定时任务投递用：schedule 到点时目标群往往是冷的（没人刚发过消息），投递桩
	* 只能 `agents.get`，拿不到活 agent 就投不出去。桥内部这份 ConversationSessions
	* 才握着完整的恢复能力（composition/setup、飞书工具注入、损坏存档隔离），
	* 所以把它暴露给桩，让桩在冷会话时调这里恢复，而不是干等或造空壳。
	*
	* 与 `acquire` 的唯一区别是不需要 `NormalizedMessage`：调用方已经有
	* conversation key（chat 作用域下即 chatId），直接复用同一套去重与绑定。
	* @param key - the conversation key (chat 作用域下即 chatId).
	* @returns the bound session.
	* @throws {Error} when this store is closed, or the ladder yielded no agent.
	*/
	async ensure(key) {
		if (this.closed) throw new Error("dsh-lark-bridge: sessions are closed");
		const bound = this.opened.get(key);
		if (bound !== void 0) return bound;
		let opening = this.opening.get(key);
		if (opening === void 0) {
			opening = this.bind(key);
			this.opening.set(key, opening);
			opening.catch(() => {
				this.opening.delete(key);
			});
		}
		return opening;
	}
	/**
	* Move one conversation to a fresh session: the engine behind `/new`. The
	* previous session stays stored — it remains visible to `/sessions` and can
	* be looked up by id — while this store rebinds the key to a newly created
	* session and, when it owns the old agent, takes that agent down.
	* @param msg - the message that asked for the rotation.
	* @param cwd - the directory the fresh session must start in, as the caller
	*   resolved it for this chat. Passed through to `ladder.create` because a
	*   rotation is a preemptive command: it never walks the inbound path that
	*   seeds the per-session directory map, so the ladder could not infer it.
	* @returns the fresh session, already bound to the conversation key.
	* @throws when this store is closed, or when creating the fresh session
	* fails — the previous binding then survives untouched.
	*/
	async rotate(msg, cwd) {
		if (this.closed) throw new Error("dsh-lark-bridge: sessions are closed");
		const key = conversationKey(this.scope, msg);
		if (this.rotating.has(key)) throw new Error("上一次开新会话还在进行中，稍等片刻再发 /new。");
		const task = this.performRotate(key, cwd);
		this.rotating.set(key, task);
		try {
			return await task;
		} finally {
			this.rotating.delete(key);
		}
	}
	/**
	* 把一条对话切到本聊天已有的某个历史会话：`/resume` 的执行体。
	*
	* 和 {@link rotate} 共用同一套 rebind 与旧 agent 处置，区别只在会话从哪来：
	* `/new` 新建一个，这里把磁盘上已经存在的那个重新打开。所以切换之后
	* `/sessions`、`/session` 以及重启后的恢复看到的都是同一份映射，不会出现
	* 「切过去了但重启又跳回来」。
	*
	* 目标必须属于本对话：会话 id 是 `feishu-<key>`，分叉再挂一个 `:r<stamp><rand>`。
	* 前缀对不上就说明那是别的聊天（或别的线程）的会话，放行等于让一个群读到
	* 另一个群的对话，所以这里直接拒绝。
	*
	* @param msg - 要求切换的那条消息（决定 conversation key）。
	* @param targetSessionId - 要切过去的历史会话 id。
	* @returns 切过去之后的会话，以及这次切换有没有写进轮换记录。
	* @throws 目标不属于本对话、会话打不开、或本 store 已关闭时。
	*/
	async attach(msg, targetSessionId) {
		if (this.closed) throw new Error("dsh-lark-bridge: sessions are closed");
		const key = conversationKey(this.scope, msg);
		const home = sessionIdFor(key);
		if (targetSessionId !== home && !targetSessionId.startsWith(`${home}${FACET_SEPARATOR$1}`)) throw new Error("目标会话不属于本对话，拒绝切换。");
		if (this.rotating.has(key)) throw new Error("上一次会话切换还在进行中，稍等片刻再发 /resume。");
		const task = this.performAttach(key, targetSessionId);
		this.rotating.set(key, task);
		try {
			return await task;
		} finally {
			this.rotating.delete(key);
		}
	}
	/**
	* The body of {@link rotate}, serialized per conversation by its caller.
	* @param key - the conversation key to rotate.
	* @param cwd - the directory the fresh session must start in.
	* @returns the fresh session plus whether the mapping reached disk.
	*/
	async performRotate(key, cwd) {
		if (this.closed) throw new Error("dsh-lark-bridge: sessions are closed");
		const newId = rotatedSessionId(sessionIdFor(key));
		const handle = await this.ladder.create(newId, cwd);
		if (this.closed) {
			await handle.dispose().catch((error) => {
				this.ladder.report(`dsh-lark-bridge: disposing the late rotation for ${key} failed: ${failureDetail(error)}`);
			});
			throw new Error(`dsh-lark-bridge: sessions closed while rotating ${key}`);
		}
		const persisted = this.rebind(key, newId);
		const previous = this.opened.get(key);
		if (previous !== void 0) await this.retire(key, previous, "pre-rotation session");
		const opened = {
			handle,
			owned: true
		};
		this.opened.set(key, opened);
		this.keys.set(handle.agent.session.id, key);
		return {
			...opened,
			persisted
		};
	}
	/**
	* The body of {@link attach}, serialized per conversation by its caller.
	* @param key - the conversation key to move.
	* @param targetSessionId - the stored session to open and bind.
	* @returns the bound session plus whether the mapping reached disk.
	*/
	async performAttach(key, targetSessionId) {
		const previous = this.opened.get(key);
		if (previous !== void 0 && previous.handle.agent.session.id === targetSessionId) return {
			...previous,
			persisted: true
		};
		const live = this.ladder.lookup(targetSessionId);
		const handle = live ?? await this.ladder.resume(targetSessionId);
		const owned = live === void 0;
		if (this.closed) {
			if (owned) await handle.dispose().catch((error) => {
				this.ladder.report(`dsh-lark-bridge: disposing the late resume for ${key} failed: ${failureDetail(error)}`);
			});
			throw new Error(`dsh-lark-bridge: sessions closed while attaching ${key}`);
		}
		const persisted = this.rebind(key, targetSessionId);
		if (previous !== void 0) await this.retire(key, previous, "pre-resume session");
		const opened = {
			handle,
			owned
		};
		this.opened.set(key, opened);
		this.keys.set(handle.agent.session.id, key);
		return {
			...opened,
			persisted
		};
	}
	/**
	* Drop one conversation's binding and dispose the agent this store owns.
	*
	* Every way a session leaves the store goes through here — `/new`,
	* `/resume`, and the close sweep — so retirement is reported once per
	* session, in one shape, and no caller can drop a binding while forgetting
	* the dispose (or the notice) that has to follow it.
	* @param key - the conversation key the session served.
	* @param session - the binding being dropped.
	* @param cause - what retired it, for the report when disposal fails.
	* @returns the disposal rejection, if any; the caller decides how loud it is.
	*/
	async retire(key, session, cause) {
		const sessionId = session.handle.agent.session.id;
		this.opened.delete(key);
		this.keys.delete(sessionId);
		try {
			this.onRetire?.(sessionId, key);
		} catch (error) {
			this.ladder.report(`dsh-lark-bridge: retire hook for ${sessionId} failed: ${failureDetail(error)}`);
		}
		if (!session.owned) return void 0;
		try {
			await session.handle.dispose();
			return;
		} catch (error) {
			this.ladder.report(`dsh-lark-bridge: disposing the ${cause} for ${key} failed: ${failureDetail(error)}`);
			return error;
		}
	}
	/**
	* Stop accepting new work and dispose every owned agent. The bindings are
	* dropped before the first await, so a second call disposes nothing twice.
	* @returns once every owned disposal has settled.
	* @throws {AggregateError} carrying every disposal rejection.
	*/
	async close() {
		this.closed = true;
		const bound = [...this.opened.entries()];
		this.opened.clear();
		this.keys.clear();
		this.opening.clear();
		const failures = (await Promise.all(bound.map(async ([key, session]) => this.retire(key, session, "session")))).filter((failure) => failure !== void 0);
		if (failures.length > 0) throw new AggregateError(failures, "dsh-lark-bridge: session disposal failed");
	}
	/**
	* Walk the ladder for one key and publish the result under it.
	* @param key - the conversation key being bound.
	* @returns the bound session.
	* @throws {Error} when the ladder yielded nothing, or when the store closed
	* mid-walk — the disposal sweep has already run, so the agent it produced is
	* taken down here instead of outliving its owner.
	*/
	async bind(key) {
		const opened = await this.reach(key);
		this.opening.delete(key);
		if (this.closed) {
			if (opened.owned) await opened.handle.dispose().catch((error) => {
				this.ladder.report(`dsh-lark-bridge: disposing the late session for ${key} failed: ${failureDetail(error)}`);
			});
			throw new Error(`dsh-lark-bridge: sessions closed while opening ${key}`);
		}
		const current = this.opened.get(key);
		if (current !== void 0) {
			if (opened.owned) await opened.handle.dispose().catch((error) => {
				this.ladder.report(`dsh-lark-bridge: disposing the superseded session for ${key} failed: ${failureDetail(error)}`);
			});
			return current;
		}
		this.opened.set(key, opened);
		this.keys.set(opened.handle.agent.session.id, key);
		return opened;
	}
	/**
	* Point one conversation at a different session id: in memory always, on
	* disk when the rotation store accepts it. The memory copy is what makes a
	* failed record a restart-time risk instead of an in-process one — the very
	* next message must not look at the id this process just left.
	* @param key - the conversation key.
	* @param sessionId - the id the conversation now lives on.
	* @returns whether the mapping reached disk.
	*/
	rebind(key, sessionId) {
		this.revived.set(key, sessionId);
		return this.rotation?.record(key, sessionId) ?? true;
	}
	/**
	* The session id one conversation currently lives on.
	* @param key - the conversation key.
	* @returns the moved id, else the original derived home.
	*/
	currentSessionId(key) {
		return this.revived.get(key) ?? this.rotation?.current(key) ?? sessionIdFor(key);
	}
	/**
	* Move one conversation off a stored session this build cannot open, and say
	* what actually broke. The stored log is never renamed or edited: it stays
	* addressable by id (`/sessions`), so the escape costs the conversation its
	* old session, not its history on disk.
	* @param key - the conversation key whose archive is unreadable.
	* @param sessionId - the unreadable session id.
	* @param failure - the recognised class of refusal.
	* @param error - the rejection that named it.
	* @returns the error to raise at the caller, carrying the chat-facing notice.
	*/
	quarantine(key, sessionId, failure, error) {
		const fresh = rotatedSessionId(sessionIdFor(key));
		const persisted = this.rebind(key, fresh);
		this.ladder.report(`dsh-lark-bridge: session ${sessionId} cannot be opened (${failure}); conversation ${key} moves to ${fresh}${persisted ? "" : " — rotation not recorded, so a restart falls back to the unreadable id"}: ${failureDetail(error)}`);
		return new Error(archiveNotice(failure, error));
	}
	/**
	* Reach the agent for one key: an already live one, else the stored session,
	* else a fresh one.
	*
	* A resume rejection means one of two very different things, and the
	* registry offers no existence probe to tell them apart: the conversation
	* was never served here (create on that id is right), or it was served and
	* its stored log cannot be read (create on that id can only answer
	* `already exists`, which buries the damage — that is the deadlock issue #6
	* reports, where every later message, `/new` included, replays the
	* collision). The two are told apart by what the rejection IS, and only the
	* second class moves the conversation off its archive.
	* @param key - the conversation key.
	* @returns the first rung that yielded an agent, with its ownership.
	* @throws when a stored session cannot be opened (the error's message is the
	* chat-facing reason) or when creation — the last rung — fails.
	*/
	async reach(key) {
		const sessionId = this.currentSessionId(key);
		const live = this.ladder.lookup(sessionId);
		if (live !== void 0) return {
			handle: live,
			owned: false
		};
		let resumeError;
		try {
			return {
				handle: await this.ladder.resume(sessionId),
				owned: true
			};
		} catch (error) {
			resumeError = error;
			recordResumeFailure(key, error);
			const failure = classifyArchive(error);
			if (failure !== void 0) throw this.quarantine(key, sessionId, failure, error);
			this.ladder.report(`dsh-lark-bridge: resuming session for ${key} failed, starting a new one: ${failureDetail(error)}`);
		}
		try {
			return {
				handle: await this.ladder.create(sessionId),
				owned: true
			};
		} catch (error) {
			if (classifyArchive(error) === DUPLICATE_LOG_CLASS) throw this.quarantine(key, sessionId, DUPLICATE_LOG_CLASS, error);
			if (!isExistingSession(error)) throw error;
			if (isAbsentSession(resumeError)) {
				const retried = await this.ladder.resume(sessionId).then((handle) => ({ handle }), (retryError) => ({ retryError }));
				if ("handle" in retried) return {
					handle: retried.handle,
					owned: true
				};
				resumeError = retried.retryError;
				recordResumeFailure(key, resumeError);
			}
			throw this.quarantine(key, sessionId, classifyArchive(resumeError) ?? "unreadable", resumeError);
		}
	}
};
//#endregion
//#region lib/types/session-reverse.js
/**
* 会话 id 反解出它属于哪个聊天。
*
* 会话 id 不是不透明的：`sessionIdFor` 给对话 key 加了前缀，而 `conversationKey`
* 把 chatId 放在最前面。所以反解是算术，不是查表：
*
*   scope `chat`          → feishu-<chatId>
*   scope `chat-thread`   → feishu-<chatId>:<threadId>
*   scope `chat-sender`   → feishu-<chatId>:<senderId>
*
* `/new` 会再追加 `:r<stamp><tail>`，`baseSessionIdOf` 已经把它剥掉了。三种 scope 里
* 承载 chat 的那一段永远在第一个，所以一次解析就够。
*
* 这件事在重启之后才有意义：桥只从入站消息学到会话属于哪个聊天，于是 schedule
* 驱动的一轮没有任何 binding 可渲染。从 id 重建 binding，是「提醒跑了」与「提醒送到
* 了」之间的差别。
* @module dsh-lark-bridge/session-reverse
*/
/** `conversationKey` 在 chat 与更细粒度之间用的分隔符。 */
const FACET_SEPARATOR = ":";
/**
* 会话 id 当初是为哪个聊天开的。
*
* 不是本通道铸造的 id 返回 `undefined`，而不是猜一个：别的界面的会话绝不能渲染进
* 飞书聊天，绑错一个聊天比丢掉一条通知更糟。
*
* @param sessionId - 任意会话 id，带不带轮换后缀都行。
* @param scope - 本部署把会话绑到哪一级。
* @returns chatId；不是本通道的 id 时返回 `undefined`。
*/
function chatOfSessionId(sessionId, scope) {
	const base = baseSessionIdOf(sessionId);
	if (base.startsWith("feishu-") === false) return void 0;
	const rest = base.slice(7);
	if (rest === "") return void 0;
	const parts = rest.split(FACET_SEPARATOR);
	const expected = scope === "chat" ? 1 : 2;
	if (parts.length !== expected) return void 0;
	const chatId = parts[0] ?? "";
	return chatId === "" ? void 0 : chatId;
}
//#endregion
//#region lib/types/chat-types.js
/**
* Which kind of chat each chat id is (`p2p`, `group`, …), remembered across
* restarts.
*
* 移植自上游 99e6d74（0.9.10）。本地 fork 的 schedule 提醒走自己的投递桩 +
* `larkSessionActivation`，同样会在「进程重启后没有任何 binding」时重建绑定，
* 而重建时猜 `p2p` 会让审批权限判错：p2p 按发送者白名单判，群聊按房间判。
* 猜成 p2p 既可能拒绝房间本该能批的审批，也可能（发送者白名单为空时）放行
* 房间策略不允许的。所以学到的类型要落盘，重建时读回来。
*
* The bridge learns a chat's type from its inbound messages, and holds it only
* in memory. That is fine for every conversation a person is typing in, because
* the next message re-teaches it. It is not fine for a scheduled reminder: the
* turn can be the first thing this process sees for that chat.
*
* So the type is written down when it is learned and read back when a binding
* has to be rebuilt. The file is small, keyed by chat id, and written through
* the same lock-and-rename discipline as the shared settings.
* @module dsh-lark-bridge/chat-types
*/
/** File name inside the bridge's own directory. */
const FILE_NAME = "chat-types.json";
/** Absolute path of the remembered chat types. */
function chatTypesFile(home) {
	return path.join(syncDir(home), FILE_NAME);
}
/**
* A JSON-backed {@link ChatTypeStore}.
*
* Reads are lazy and cached: the map is loaded once and kept in step with what
* this process learns. A write failure is reported, not thrown into the event
* path that triggered it — remembering is an improvement, not a precondition.
*
* @param report - called with a line when a write fails.
* @param home - override for tests.
* @returns the store.
*/
function createChatTypeStore(report, home) {
	const known = /* @__PURE__ */ new Map();
	let loaded;
	const ensureLoaded = async () => {
		loaded ??= (async () => {
			try {
				const raw = await fsp.readFile(chatTypesFile(home), "utf8");
				const parsed = JSON.parse(raw);
				if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return;
				for (const [chatId, chatType] of Object.entries(parsed)) if (typeof chatType === "string" && chatType !== "") known.set(chatId, chatType);
			} catch {}
		})();
		await loaded;
	};
	const persist = () => {
		withLock(home, async () => {
			const dir = syncDir(home);
			await fsp.mkdir(dir, { recursive: true });
			const file = chatTypesFile(home);
			let onDisk = {};
			try {
				const parsed = JSON.parse(await fsp.readFile(file, "utf8"));
				if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) onDisk = parsed;
			} catch {}
			const merged = {
				...onDisk,
				...Object.fromEntries(known)
			};
			const tmp = path.join(dir, `.${FILE_NAME}.${process.pid}.tmp`);
			await fsp.writeFile(tmp, `${JSON.stringify(Object.fromEntries(Object.entries(merged).sort()), null, 2)}\n`, { mode: 384 });
			await fsp.rename(tmp, file);
		}).catch((error) => {
			report(`dsh-lark-bridge: could not remember chat types: ${String(error)}`);
		});
	};
	return {
		remember(chatId, chatType) {
			if (chatId === "" || chatType === "") return;
			if (known.get(chatId) === chatType) return;
			known.set(chatId, chatType);
			persist();
		},
		async lookup(chatId) {
			await ensureLoaded();
			return known.get(chatId);
		}
	};
}
//#endregion
//#region lib/types/session-preview.js
/**
* 会话尾部预览：`/resume` 列表里「上次做到哪」那一行。
*
* 切回一个历史会话时，飞书聊天窗口看不到那段对话——旧会话的消息从没在这个
* 群里出现过。只回一句「已切到会话 xxx」等于把人扔进黑盒：他不知道这是哪个
* 会话、上次停在哪、还有什么事没完。所以预览要给出**最后一句你说的话**和
* **最后一句我回的话**，这两句比任何摘要都好认。
*
* 数据全部来自会话日志本身，不触发模型推理：切会话是低频操作，但让它烧一次
* token 既慢又会往会话里写一条「总结」，污染真实历史。
*
* 日志格式是「一个 zstd 帧压多行 JSONL、帧与帧首尾相接」。要读尾部就得先扫
* 帧边界（只解析帧头与块头，不解压），再从后往前解压到找齐两条消息为止。
* 实测 9.5 MB 的会话扫帧 2 ms、提取 1 ms。
*
* @module dsh-lark-bridge/session-preview
*/
const decompress = promisify(zstdDecompress);
/** zstd 帧魔数（文件里按小端存放）。 */
const ZSTD_MAGIC = 4247762216;
/**
* 超过这个大小的会话不预览。
*
* 读整个文件是这里最省事的做法，而一个上百 MB 的会话会把「列表」变成一次
* 磁盘冲击。超限时只是少了预览，时间和目录照常显示。
*/
const MAX_PREVIEW_BYTES = 67108864;
/**
* 扫出缓冲区里每个 zstd 帧的边界。
*
* 只读帧头与块头，跳过块数据，所以几 MB 的文件是毫秒级。首帧从偏移 0 开始
* 之后帧首尾相接，但压缩数据里可能偶然出现魔数，所以对不上魔数时逐字节
* 前移重新对齐，而不是直接放弃。
* @param buffer - 整个会话日志文件。
* @returns 帧边界，按出现顺序。
*/
function scanFrames(buffer) {
	const frames = [];
	let i = 0;
	while (i + 4 <= buffer.length) {
		if (buffer.readUInt32LE(i) !== ZSTD_MAGIC) {
			i += 1;
			continue;
		}
		const start = i;
		i += 4;
		if (i >= buffer.length) break;
		const descriptor = buffer[i];
		i += 1;
		const fcsFlag = descriptor >> 6;
		const singleSegment = descriptor >> 5 & 1;
		const checksum = descriptor >> 2 & 1;
		const dictFlag = descriptor & 3;
		if (singleSegment === 0) i += 1;
		i += [
			0,
			1,
			2,
			4
		][dictFlag] ?? 0;
		i += fcsFlag === 0 ? singleSegment === 1 ? 1 : 0 : [
			0,
			2,
			4,
			8
		][fcsFlag] ?? 0;
		let last = false;
		while (!last && i + 3 <= buffer.length) {
			const header = buffer[i] | buffer[i + 1] << 8 | buffer[i + 2] << 16;
			i += 3;
			last = (header & 1) === 1;
			const blockType = header >> 1 & 3;
			const blockSize = header >>> 3;
			i += blockType === 1 ? 1 : blockSize;
		}
		if (checksum === 1) i += 4;
		if (i > buffer.length) break;
		frames.push({
			start,
			end: i
		});
	}
	return frames;
}
/**
* 会话 id 在磁盘上的目录名：冒号被写成 `~003A`。
*
* 目录名是文件系统事实，不跟着界面上的脱敏走；用 id 直接推导比读目录内容快，
* 也不会因为某个会话的 header 读不出来就找不到文件。
* @param sessionId - 会话 id。
* @returns 目录名。
*/
function sessionDirName(sessionId) {
	return sessionId.replace(/:/g, "~003A");
}
/**
* 找到某个会话的日志文件。
*
* 会话按「工作目录编码 / 会话 id 编码」两层存放，工作目录那一层无法从 id
* 推导（同一个 id 可能出现在换过目录的对话里），所以逐层探一遍。目录数在
* 百级，每次 stat 一次，几毫秒。
* @param sessionId - 会话 id。
* @param home - harness home 覆盖，测试用。
* @returns 日志文件的绝对路径，找不到时为 undefined。
*/
async function findSessionFile(sessionId, home) {
	const root = path.join(rotationHome(home), "sessions");
	const name = sessionDirName(sessionId);
	let cwdDirs;
	try {
		cwdDirs = await readdir(root);
	} catch {
		return;
	}
	for (const cwdDir of cwdDirs) {
		const file = path.join(root, cwdDir, name, "session.v4.jsonl.zstd");
		try {
			if ((await stat(file)).isFile()) return file;
		} catch {}
	}
}
/**
* 剥掉消息开头的发送者信封。
*
* 桥写进会话的用户消息带前缀，两种形状：`发送者: [时间 · …]` 独占第一行，
* 正文从第二行开始；或者 `发送者: 正文` 挤在一行。两种都要剥，否则预览
* 显示的是 `{{PERSON_…}}: [2026-11-04 15:07:36 …]` 这种没人想看的东西。
* 正文自己以「注意: …」开头的不能被误剥，所以冒号前含中文就不动。
* @param text - 原始消息文本。
* @returns 正文。
*/
function stripEnvelope(text) {
	const firstBreak = text.indexOf("\n");
	const firstLine = firstBreak === -1 ? text : text.slice(0, firstBreak);
	if (firstBreak !== -1 && /^\S.{0,80}:\s*\[[^\]]*\]\s*$/.test(firstLine)) return text.slice(firstBreak + 1).trim();
	const inline = /^(\S{1,80}):\s+(.+)$/s.exec(text);
	if (inline !== null && !/[\u4e00-\u9fff]/.test(inline[1])) return inline[2].trim();
	return text.trim();
}
/**
* 把一次预览的规模压成一行，放在会话标题下面。
*
* 只报轮次是不够的：一个 54 轮的会话可能因为跑了三千多次工具调用而变成
* 几 MB（实测如此），也可能只是几 KB 的闲聊。反过来，几 MB 的会话也可能
* 只有 1 轮。所以三样都得给——说了几轮、你说了几句、干了多少活——再加一个
* 「💬/📄」标记，让人一眼分出「那个很长的会话」。
* @param preview - 一次会话预览。
* @returns 形如「54 轮 · 你说了 39 句 · 3889 次工具调用 · 7.9 MB」。
*/
function describeScale(preview) {
	const parts = [];
	if (preview.turns !== void 0 && preview.turns > 0) parts.push(`${preview.turns} 轮`);
	if (preview.userMessages !== void 0 && preview.userMessages > 0) parts.push(`你说了 ${preview.userMessages} 句`);
	if (preview.toolCalls !== void 0 && preview.toolCalls > 0) parts.push(`${preview.toolCalls} 次工具调用`);
	if (preview.bytes !== void 0 && preview.bytes > 0) parts.push(formatBytes(preview.bytes));
	return parts.join(" · ");
}
/**
* 把字节数写成习惯的单位。
* @param bytes - 字节数。
* @returns 形如 `7.9 MB`；不足 1 KB 用字节。
*/
function formatBytes(bytes) {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1048576) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
	return `${(bytes / 1048576).toFixed(1)} MB`;
}
/**
* 一段对话持续了多久，写成「3 天」「5 小时」这种。
*
* 跨度和规模是两回事：一个连聊三天的会话可能只有 20 轮，但它显然比
* 一个两小时里说了 60 句的会话更「长」。两者一起看才判断得准。
* @param preview - 一次会话预览。
* @returns 形如 `3.9 天`；拿不到起止时间时为空串。
*/
function describeSpan(preview) {
	if (preview.startedAt === void 0 || preview.lastActivity === void 0) return "";
	const ms = preview.lastActivity - preview.startedAt;
	if (!(ms > 0)) return "";
	const hours = ms / 36e5;
	if (hours < 1) return "不到 1 小时";
	if (hours < 24) return `${Math.round(hours)} 小时`;
	return `${(hours / 24).toFixed(1)} 天`;
}
/**
* 把一段消息压成一行预览。
* @param text - 原始文本。
* @param maxChars - 最多保留多少字符。
* @returns 压平并截断后的文本。
*/
function condense(text, maxChars) {
	const flat = text.replace(/\s+/g, " ").trim();
	if (flat.length <= maxChars) return flat;
	return `${flat.slice(0, maxChars)}…`;
}
/**
* 从一条消息的 content 里拼出正文。
* @param parts - 消息内容片段。
* @returns 文本片段拼起来的结果；没有文本片段时为空串。
*/
function textOf(parts) {
	if (parts === void 0) return "";
	return parts.filter((part) => part.type === "text" && typeof part.text === "string").map((part) => part.text).join("\n").trim();
}
/**
* 读一个会话的尾部预览。
*
* 从最后一帧往前解压，直到拿齐「最后一句你说的话」和「最后一句我回的话」。
* 读不到（文件不在、超限、损坏、格式不认识）都返回 undefined —— 预览是
* 锦上添花，不能让它把 `/resume` 弄挂。
* @param file - 会话日志文件路径。
* @param options - 帧数与字符数上限。
* @returns 预览，或 undefined。
*/
async function readSessionPreview(file, options = {}) {
	const maxFrames = options.maxFrames ?? 400;
	const maxChars = options.maxChars ?? 120;
	let buffer;
	try {
		const info = await stat(file);
		if (!info.isFile() || info.size > MAX_PREVIEW_BYTES) return void 0;
		const handle = await open(file, "r");
		try {
			buffer = Buffer.alloc(info.size);
			await handle.read(buffer, 0, info.size, 0);
		} finally {
			await handle.close();
		}
	} catch {
		return;
	}
	const frames = scanFrames(buffer);
	if (frames.length === 0) return void 0;
	let lastUser;
	let lastAssistant;
	let lastActivity;
	let startedAt;
	let userMessages = 0;
	let toolCalls = 0;
	const turnNumbers = /* @__PURE__ */ new Set();
	for (const span of frames) {
		let raw;
		try {
			raw = (await decompress(buffer.subarray(span.start, span.end))).toString("utf8");
		} catch {
			continue;
		}
		for (const line of raw.split("\n")) {
			if (line === "") continue;
			let event;
			try {
				event = JSON.parse(line);
			} catch {
				continue;
			}
			if (startedAt === void 0 && typeof event.time === "number") startedAt = event.time;
			if (event.type === "turn/start" && typeof event.data?.turn === "number") turnNumbers.add(event.data.turn);
			else if (event.type === "user/message" && event.data?.source?.kind === "user") userMessages += 1;
			else if (event.type === "tool/call") toolCalls += 1;
		}
	}
	for (let index = frames.length - 1; index >= 0 && frames.length - index <= maxFrames; index -= 1) {
		const span = frames[index];
		let raw;
		try {
			raw = (await decompress(buffer.subarray(span.start, span.end))).toString("utf8");
		} catch {
			continue;
		}
		const lines = raw.split("\n");
		for (let lineIndex = lines.length - 1; lineIndex >= 0; lineIndex -= 1) {
			const line = lines[lineIndex];
			if (line === "") continue;
			let event;
			try {
				event = JSON.parse(line);
			} catch {
				continue;
			}
			if (lastActivity === void 0 && typeof event.time === "number") lastActivity = event.time;
			if (lastAssistant === void 0 && event.type === "assistant/message") {
				const text = textOf(event.data?.message?.content);
				if (text !== "") lastAssistant = condense(text, maxChars);
			}
			if (lastUser === void 0 && event.type === "user/message" && event.data?.source?.kind === "user") {
				const text = textOf(event.data?.content);
				if (text !== "") lastUser = condense(stripEnvelope(text), maxChars);
			}
			if (lastUser !== void 0 && lastAssistant !== void 0) break;
		}
		if (lastUser !== void 0 && lastAssistant !== void 0) break;
	}
	if (lastUser === void 0 && lastAssistant === void 0 && lastActivity === void 0) return void 0;
	return {
		...lastUser === void 0 ? {} : { lastUser },
		...lastAssistant === void 0 ? {} : { lastAssistant },
		...lastActivity === void 0 ? {} : { lastActivity },
		...startedAt === void 0 ? {} : { startedAt },
		userMessages,
		turns: turnNumbers.size,
		toolCalls,
		bytes: buffer.length
	};
}
/**
* 一次性拿多个会话的预览，逐个读、按顺序返回。
*
* 不并发读是为了让内存峰值等于「最大单个会话」而不是「所有会话之和」——
* 列表最多也就十来个，串行的几十毫秒换一个不会爆的内存曲线是划算的。
* @param sessionIds - 会话 id 列表。
* @param options - 透传给 {@link readSessionPreview}。
* @returns 与入参等长的数组，读不到的为 undefined。
*/
async function readPreviews(sessionIds, options = {}) {
	const out = [];
	for (const sessionId of sessionIds) {
		const file = await findSessionFile(sessionId, options.home);
		out.push(file === void 0 ? void 0 : await readSessionPreview(file, options));
	}
	return out;
}
//#endregion
//#region lib/types/reaction.js
/**
* Message reaction feedback: the bot's own emoji reaction on the triggering
* message, so a human sees that the bot received it and is working, without
* any chat text. States replace each other: acknowledging, working, then a
* terminal result (success / failure), or clearing entirely when configured.
*
* Feishu lets an app add and remove its own reactions on a message; only the
* bot's own reactions can be removed. The tracker holds the `reaction_id`
* each add returns so the same emoji can be swapped for the next one.
* @module dsh-lark-bridge/reaction
*/
/**
* Default feedback, using Feishu's reaction emoji_type vocabulary (the
* platform only accepts these codes — arbitrary Unicode emoji are rejected
* with `231001 reaction type is invalid`):
* OK 收到 → THINKING 思考 → DONE 完成（失败 ERROR）.
*/
const DEFAULT_REACTION_PRESET = {
	ack: "OK",
	working: "THINKING",
	success: "DONE",
	failure: "ERROR",
	clearWhenDone: false
};
/**
* Track one message's reaction through the lifecycle. Every transition first
* removes the previous reaction (best-effort) then adds the next one; failures
* to remove are reported through `onError` and never abort the transition.
*
* Only one reaction is ever on the message at a time, so the feedback reads
* as a single morphing emoji rather than a stack.
* @param port - reaction operations.
* @param preset - the emoji lifecycle.
* @param onError - report a reaction failure to the operator.
* @returns the tracker.
*/
function createReactionTracker(port, preset = DEFAULT_REACTION_PRESET, onError = () => {}) {
	const states = /* @__PURE__ */ new Map();
	const swap = async (messageId, state, emoji) => {
		if (state.currentId !== void 0) {
			await port.removeReaction(messageId, state.currentId).catch(onError);
			state.currentId = void 0;
		}
		if (emoji === "") return;
		try {
			state.currentId = await port.addReaction(messageId, emoji);
		} catch (error) {
			onError(error);
		}
	};
	const settle = async (messageId, emoji, clearDelayMs) => {
		let state = states.get(messageId);
		if (state === void 0) {
			state = {
				currentId: void 0,
				settled: false,
				acked: false
			};
			states.set(messageId, state);
		}
		if (state.settled) return;
		state.settled = true;
		if (emoji !== "") await swap(messageId, state, emoji);
		if (preset.clearWhenDone && state.currentId !== void 0) {
			const id = state.currentId;
			setTimeout(() => {
				port.removeReaction(messageId, id).catch(onError);
				states.delete(messageId);
			}, clearDelayMs);
		}
	};
	return {
		async ack(messageId) {
			let state = states.get(messageId);
			if (state === void 0) {
				state = {
					currentId: void 0,
					settled: false,
					acked: false
				};
				states.set(messageId, state);
			}
			if (state.settled || state.acked) return;
			state.acked = true;
			if (preset.ack !== "") await swap(messageId, state, preset.ack);
		},
		async working(messageId) {
			const state = states.get(messageId);
			if (state === void 0 || state.settled) return;
			if (preset.working !== "") await swap(messageId, state, preset.working);
		},
		done(messageId) {
			return settle(messageId, preset.success, 4e3);
		},
		fail(messageId) {
			return settle(messageId, preset.failure, 6e3);
		},
		/** Forget a message (its chat was disposed); the reaction stays as it was. */
		forget(messageId) {
			states.delete(messageId);
		}
	};
}
//#endregion
//#region lib/types/goal-watch.js
/**
* Which conversations still hold an active goal, kept across a host restart.
*
* A goal is durable in the session log, but its *continuation authority* is not:
* after a restart the runtime leaves it `disarmed` and waits for the next human
* message before re-arming. That is a deliberate safety default, and it is why
* a long task silently stops being driven the moment the bridge is deployed to.
*
* The bridge cannot enumerate the host's goals — the service only answers
* `get(agent)`, which needs an agent it has not opened yet. So the sessions that
* matter are recorded here as they become active, and a boot reads this list
* back to decide which ones to re-open and re-arm.
*
* The file is local on purpose: a session id names something on this machine.
* @module dsh-lark-bridge/goal-watch
*/
/** How long an entry survives without a refresh. */
const STALE_MS = 6048e5;
/**
* The harness home the watch file lives in: `DSH_HOME` when set, else `~/.dsh`.
* @param home - override for tests.
* @returns the directory path (not created here).
*/
function goalWatchHome(home) {
	return home ?? process.env.DSH_HOME ?? path.join(process.env.HOME ?? homedir(), ".dsh");
}
/**
* Path of the watch file.
* @param home - override for tests.
* @returns the file path.
*/
function goalWatchFile(home) {
	return path.join(goalWatchHome(home), "lark-bridge-goals.json");
}
/**
* Build the watch store.
* @param home - harness home override (tests).
* @returns the store the bridge drives.
*/
function createGoalWatch(home) {
	const file = goalWatchFile(home);
	let cache;
	const load = () => {
		if (cache !== void 0) return cache;
		try {
			const raw = readFileSync(file, "utf8");
			const parsed = JSON.parse(raw);
			const rows = Array.isArray(parsed.goals) ? parsed.goals : [];
			const cutoff = Date.now() - STALE_MS;
			cache = rows.filter((row) => {
				if (typeof row !== "object" || row === null) return false;
				const entry = row;
				if (typeof entry.sessionId !== "string" || typeof entry.chatId !== "string") return false;
				if (typeof entry.objective !== "string" || typeof entry.seenAt !== "string") return false;
				const seen = Date.parse(entry.seenAt);
				return Number.isFinite(seen) && seen >= cutoff;
			});
		} catch {
			cache = [];
		}
		return cache;
	};
	const persist = (entries) => {
		cache = [...entries];
		try {
			mkdirSync(path.dirname(file), { recursive: true });
			const tmp = `${file}.${process.pid}.tmp`;
			writeFileSync(tmp, JSON.stringify({
				version: 1,
				goals: entries
			}, null, 2), "utf8");
			renameSync(tmp, file);
			return true;
		} catch {
			return false;
		}
	};
	return {
		remember(entry) {
			const now = (/* @__PURE__ */ new Date()).toISOString();
			const next = load().filter((row) => row.sessionId !== entry.sessionId);
			next.unshift({
				...entry,
				seenAt: now
			});
			persist(next);
		},
		forget(sessionId) {
			const current = load();
			if (!current.some((row) => row.sessionId === sessionId)) return;
			persist(current.filter((row) => row.sessionId !== sessionId));
		},
		pending() {
			return [...load()].sort((a, b) => Date.parse(b.seenAt) - Date.parse(a.seenAt));
		}
	};
}
//#endregion
//#region lib/types/restart-state.js
/**
* The bridge's own state that has to survive a restart.
*
* 宿主持久的是**会话**（历史、模型选择、目标），桥自己那一层却全在内存里：等回答
* 的提问、等确认的审批、`/tools disable` 的运行时禁用、各类卡片的消息 id、正在
* 进行中的流式卡、以及「哪一轮被重启打断」。重启一次，这些就都消失，用户的感受
* 是「问题点了没反应」「卡片不刷新了」「我禁掉的工具又回来了」。
*
* 这个模块只负责**存**，不负责怎么用：一个原子写的 JSON，读坏当空，条目带 24 小时
* 过期（过期的待回答不该在第二天突然能点）。用它的地方在 `bridge.ts` 与
* `questions.ts`。
* @module dsh-lark-bridge/restart-state
*/
/** How long an entry stays usable. A day-old pending question is not answerable. */
const RESTART_STATE_TTL_MS = 864e5;
/**
* The harness home this file lives in: `DSH_HOME` when set, else `~/.dsh`.
* @param home - override for tests.
* @returns the directory path (not created here).
*/
function restartStateHome(home) {
	return home ?? process.env.DSH_HOME ?? path.join(process.env.HOME ?? homedir(), ".dsh");
}
/**
* Path of the state file.
* @param home - override for tests.
* @returns the file path.
*/
function restartStateFile(home) {
	return path.join(restartStateHome(home), "lark-bridge-restart.json");
}
/**
* Read the persisted state, dropping anything stale or malformed.
* @param file - the state file.
* @returns the fresh state; empty when the file is missing or corrupt.
*/
function readState(file) {
	const cutoff = Date.now() - RESTART_STATE_TTL_MS;
	const fresh = (stamp) => {
		if (typeof stamp !== "string") return false;
		const at = Date.parse(stamp);
		return Number.isFinite(at) && at >= cutoff;
	};
	let stored;
	try {
		stored = JSON.parse(readFileSync(file, "utf8"));
	} catch {
		return {
			questions: [],
			approvals: [],
			turns: [],
			cards: [],
			deniedTools: []
		};
	}
	const list = (value) => Array.isArray(value) ? value : [];
	return {
		questions: list(stored.questions).filter((row) => {
			if (typeof row !== "object" || row === null) return false;
			const entry = row;
			return typeof entry.token === "string" && typeof entry.chatId === "string" && typeof entry.sessionId === "string" && Array.isArray(entry.questions) && fresh(entry.askedAt);
		}),
		approvals: list(stored.approvals).filter((row) => {
			if (typeof row !== "object" || row === null) return false;
			const entry = row;
			return typeof entry.id === "string" && typeof entry.chatId === "string" && typeof entry.sessionId === "string" && typeof entry.title === "string" && fresh(entry.askedAt);
		}),
		turns: list(stored.turns).filter((row) => {
			if (typeof row !== "object" || row === null) return false;
			const entry = row;
			return typeof entry.chatId === "string" && typeof entry.sessionId === "string" && typeof entry.turn === "number" && fresh(entry.startedAt);
		}),
		cards: list(stored.cards).filter((row) => {
			if (typeof row !== "object" || row === null) return false;
			const entry = row;
			return typeof entry.chatId === "string" && typeof entry.kind === "string" && typeof entry.messageId === "string" && fresh(entry.updatedAt);
		}),
		deniedTools: list(stored.deniedTools).filter((row) => typeof row === "string")
	};
}
/**
* Write one state atomically.
*
* 写临时文件再 rename：半截写坏的文件会让下次开机读成空、悄悄丢掉所有待回答，
* 而这正是这个模块要防的那类故障。
* @param file - the state file.
* @param state - what to write.
* @returns whether it reached disk; the in-memory copy stays either way.
*/
function writeState(file, state) {
	try {
		mkdirSync(path.dirname(file), { recursive: true });
		const tmp = `${file}.${process.pid}.tmp`;
		writeFileSync(tmp, JSON.stringify({
			version: 1,
			...state
		}, null, 2), "utf8");
		renameSync(tmp, file);
		return true;
	} catch {
		return false;
	}
}
/**
* Build the store the bridge drives.
* @param home - harness home override (tests).
* @returns the store.
*/
function createRestartStore(home) {
	const file = restartStateFile(home);
	let cache;
	const current = () => cache ??= readState(file);
	const commit = (next) => {
		cache = next;
		writeState(file, next);
	};
	return {
		load() {
			return current();
		},
		rememberQuestion(question) {
			const state = current();
			commit({
				...state,
				questions: [question, ...state.questions.filter((row) => row.token !== question.token)]
			});
		},
		forgetQuestion(token) {
			const state = current();
			if (!state.questions.some((row) => row.token === token)) return;
			commit({
				...state,
				questions: state.questions.filter((row) => row.token !== token)
			});
		},
		rememberApproval(approval) {
			const state = current();
			commit({
				...state,
				approvals: [approval, ...state.approvals.filter((row) => row.id !== approval.id)]
			});
		},
		forgetApproval(id) {
			const state = current();
			if (!state.approvals.some((row) => row.id === id)) return;
			commit({
				...state,
				approvals: state.approvals.filter((row) => row.id !== id)
			});
		},
		rememberDeniedTools(tools) {
			const state = current();
			commit({
				...state,
				deniedTools: [...tools]
			});
		},
		startTurn(turn) {
			const state = current();
			commit({
				...state,
				turns: [turn, ...state.turns.filter((row) => row.chatId !== turn.chatId)]
			});
		},
		endTurn(chatId) {
			const state = current();
			if (!state.turns.some((row) => row.chatId === chatId)) return;
			commit({
				...state,
				turns: state.turns.filter((row) => row.chatId !== chatId)
			});
		},
		rememberCard(card) {
			const state = current();
			const rest = state.cards.filter((row) => !(row.chatId === card.chatId && row.kind === card.kind));
			commit({
				...state,
				cards: [card, ...rest]
			});
		},
		forgetCard(chatId, kind) {
			const state = current();
			if (!state.cards.some((row) => row.chatId === chatId && row.kind === kind)) return;
			commit({
				...state,
				cards: state.cards.filter((row) => !(row.chatId === chatId && row.kind === kind))
			});
		}
	};
}
//#endregion
//#region lib/types/panel.js
/**
* The console card: the bridge's own operations as things you press.
*
* Feishu slash commands are fine once you know them and miserable before that —
* nobody discovers `/ws use <dir>` by looking at a chat. A card can show the
* current state and offer the change next to it, which is the whole point of
* this module.
*
* What a card can do is narrower than it looks, and the design follows from it:
*
* - A card is static. It changes only when the bridge sends a new one, so every
*   interaction is "submit → bridge rewrites the card → you see the new state".
* - `form` may only sit at the card root, so each control group is its own form
*   with its own submit button. Nothing nests.
* - A form submission reports the button that submitted it (`action.name`) and
*   the field values (`action.formValue`), which is exactly the identity the
*   dispatcher needs.
*
* The sections below are rendered by one loop that knows nothing about models or
* workspaces. Adding an operation means adding a section, not editing the card.
* @module dsh-lark-bridge/panel
*/
/** The card-button / form-submit payload the console uses. */
const PANEL_ACTION = "dsh-lark-bridge/panel";
/** Prefix of a form submit button's `name`, carrying which section it submits. */
const PANEL_SUBMIT_PREFIX = "panel-submit-";
/**
* Narrow an arbitrary card-action value to this plugin's console payload.
* @param value - raw button value from a card action event.
* @returns the typed payload, or undefined for foreign card actions.
*/
function panelActionValue(value) {
	if (typeof value !== "object" || value === null) return void 0;
	const record = value;
	if (record.kind !== "dsh-lark-bridge/panel") return void 0;
	if (typeof record.section !== "string" || typeof record.op !== "string") return void 0;
	return {
		section: record.section,
		op: record.op,
		...typeof record.value === "string" ? { value: record.value } : {}
	};
}
/** The action payload a control embeds. */
function actionValue(section, op, value) {
	return {
		kind: PANEL_ACTION,
		section,
		op,
		...value === void 0 ? {} : { value }
	};
}
/** A `plain_text` element: the only text form untrusted values may take. */
function plainText$1(content) {
	return {
		tag: "plain_text",
		content
	};
}
/**
* A small explanatory line.
*
* **Not `tag: 'note'`.** schema 2.0 dropped that tag, and cardkit rejects the
* WHOLE card rather than the one element: `code=200861 … unsupported tag note`,
* with `card_id: ""` in the response body. The SDK only reads `data.card_id`,
* so the caller sees the useless `cardkit.card.create returned no card_id
* (code=unknown)` — the platform's real error never surfaces. A `div` holding
* `plain_text` is the shape this card already uses elsewhere and 2.0 accepts.
* @param content - the line to show.
* @returns a body element.
*/
function hint(content) {
	return {
		tag: "div",
		text: plainText$1(content)
	};
}
/** `45,000 / 128,000（35%）` — a usage figure a reader can judge at a glance. */
function describeUsage(used, window) {
	if (used === void 0) return "上下文不可读";
	const count = used.toLocaleString("en-US");
	if (window === void 0 || window <= 0) return `上下文约 ${count}`;
	const percent = Math.min(100, Math.round(used / window * 100));
	return `上下文约 ${count} / ${window.toLocaleString("en-US")}（${percent}%）`;
}
/**
* The model section: a form holding one dropdown and its submit button.
*
* CardKit 2.0 gives us a `form` container, which JSON 1.0 did not have. That is
* what makes a dropdown submit its value through `formValue` instead of needing
* the 1.0 `behaviors` callback workaround. Every interactive child needs a
* unique `name` across the whole card, hence the `panel-…` prefixes.
* @param view - the state being rendered.
* @returns the section's elements.
*/
function modelSection(view) {
	const activeEntry = view.models.find((entry) => `${entry.provider}/${entry.id}` === view.currentModel);
	const label = activeEntry === void 0 ? view.currentModel : `${activeEntry.providerName} · ${activeEntry.name}`;
	const elements = [{
		tag: "div",
		text: {
			tag: "lark_md",
			content: `**模型**　${label}`
		}
	}];
	if (view.models.length === 0) {
		elements.push(hint("宿主没有报出可用的模型目录。"));
		return {
			id: "model",
			elements
		};
	}
	const options = view.models.slice(0, 40).map((entry) => ({
		text: plainText$1(`${entry.providerName} · ${entry.name}`),
		value: `${entry.provider}/${entry.id}`
	}));
	const activeInList = options.some((option) => option.value === view.currentModel);
	elements.push({
		tag: "form",
		name: "panel-model-form",
		direction: "horizontal",
		vertical_spacing: "small",
		elements: [{
			tag: "select_static",
			name: "panel-model",
			type: "default",
			width: "fill",
			required: false,
			...activeInList ? { initial_option: label } : {},
			placeholder: plainText$1("选择模型"),
			options
		}, {
			tag: "button",
			name: `${PANEL_SUBMIT_PREFIX}model`,
			form_action_type: "submit",
			type: "primary",
			text: plainText$1("切换")
		}]
	});
	return {
		id: "model",
		elements
	};
}
/**
* The workspace section: a dropdown of registered directories.
*
* Same shape as the model section on purpose — a reader who learned one learned
* both. An empty registry still shows the current directory, so the card never
* says it knows nothing about where sessions land.
* @param view - the state being rendered.
* @returns the section's elements.
*/
function workspaceSection(view) {
	const elements = [{
		tag: "div",
		text: {
			tag: "lark_md",
			content: `**项目指令**　\`${view.currentWorkspace}\``
		}
	}];
	const pending = view.boundWorkspace !== void 0 && view.boundWorkspace !== view.currentWorkspace ? view.boundWorkspace : void 0;
	if (pending !== void 0) elements.push(hint(view.canSwitchLive === false ? `已绑定 ${pending}，本会话仍在上面那个目录，发 /new 后生效` : `已绑定 ${pending}，但本会话没能切过去——再点一次「绑定」重试，或发 /new 开新会话`));
	if (view.workspaces.length === 0) {
		elements.push(hint("还没有注册过其他工作区。用 /ws 注册一个。"));
		return {
			id: "workspace",
			elements
		};
	}
	const options = view.workspaces.slice(0, 40).map((path) => ({
		text: plainText$1(path),
		value: path
	}));
	const currentInList = options.some((option) => option.value === view.currentWorkspace);
	elements.push({
		tag: "form",
		name: "panel-workspace-form",
		direction: "horizontal",
		vertical_spacing: "small",
		elements: [{
			tag: "select_static",
			name: "panel-workspace",
			type: "default",
			width: "fill",
			required: false,
			...currentInList ? { initial_option: view.currentWorkspace } : {},
			placeholder: plainText$1("选择工作区"),
			options
		}, {
			tag: "button",
			name: `${PANEL_SUBMIT_PREFIX}workspace`,
			form_action_type: "submit",
			type: "primary",
			text: plainText$1("绑定")
		}]
	});
	elements.push(hint(view.canSwitchLive === false ? "绑定后发 /new 开新会话生效" : "绑定后本会话立即切换"));
	return {
		id: "workspace",
		elements
	};
}
/**
* The action row: things that are pressed rather than chosen.
*
* 「新建会话」 replays a `/new` through the ordinary inbound path rather than
* calling anything directly — `/new` is a HOST command, and the bridge's only
* entry point into command execution is a message. Replaying keeps the argument
* plumbing, authorization and device checks that a direct call would have to
* reconstruct. The synthetic message carries no `om_` id, so the bridge does not
* try to reply into a thread that does not exist.
*
* 「刷新」 exists because the card is a snapshot: a reader who watched a turn
* finish has no other way to make it re-read the state. Both are safe to press —
* neither destroys anything.
* @param _view - the state being rendered (unused; kept for section symmetry).
* @returns the section's elements.
*/
function actionsSection(_view) {
	const button = (name, op, text) => ({
		tag: "button",
		name,
		text: plainText$1(text),
		type: "default",
		value: actionValue("actions", op)
	});
	return {
		id: "actions",
		elements: [{
			tag: "column_set",
			horizontal_spacing: "small",
			columns: [{
				tag: "column",
				width: "auto",
				elements: [button("panel-refresh", "refresh", "🔄 刷新")]
			}, {
				tag: "column",
				width: "auto",
				elements: [button("panel-new-session", "new-session", "✨ 新建会话")]
			}]
		}]
	};
}
/**
* The diagnostics section: what the last card operation actually returned.
*
* Exists because "the card never appeared" is the one failure a card cannot
* report about itself — there is nothing on screen to press. When `/console`
* fails, the bridge sends a plain-text message that carries this section's data
* as a card, so the platform's own error code and log id are readable in the
* chat instead of being swallowed by the caller's `catch`.
* @param view - the state being rendered.
* @returns the section's elements.
*/
function diagnosticsSection(view) {
	const lines = view.diagnostics ?? [];
	const elements = [{
		tag: "div",
		text: {
			tag: "lark_md",
			content: `**诊断**　最近一次卡片操作`
		}
	}];
	if (lines.length === 0) {
		elements.push(hint("没有记录到失败的卡片操作。"));
		return {
			id: "diagnostics",
			elements
		};
	}
	for (const line of lines) elements.push({
		tag: "div",
		text: {
			tag: "plain_text",
			content: line
		}
	});
	return {
		id: "diagnostics",
		elements
	};
}
/** The sections this card is made of, in display order. */
const PANEL_SECTIONS = [
	modelSection,
	workspaceSection,
	actionsSection
];
/** The sections a failure report shows: the error, then what was being done. */
const PANEL_FAILURE_SECTIONS = [
	diagnosticsSection,
	modelSection,
	workspaceSection
];
/**
* Build the console card for one view of the state.
*
* CardKit 2.0, sent as a managed card entity (`port.createCard` + `cardId`),
* which is the only way to get real in-place updates via `updateCardById`.
* This same package's question cards already ship 2.0 forms, so the structure
* here mirrors theirs rather than guessing at it.
* @param view - the state as last read.
* @returns a Feishu card object.
*/
function panelCard(view) {
	const elements = [{
		tag: "div",
		text: {
			tag: "lark_md",
			content: `会话 \`${view.sessionId}\`\n${describeUsage(view.contextUsed, view.contextWindow)}`
		}
	}];
	(view.diagnostics === void 0 ? PANEL_SECTIONS : PANEL_FAILURE_SECTIONS).forEach((section, index) => {
		if (index > 0) elements.push({ tag: "hr" });
		elements.push(...section(view).elements);
	});
	return {
		schema: "2.0",
		config: { width_mode: "fill" },
		header: {
			template: view.diagnostics === void 0 ? "blue" : "red",
			title: plainText$1(view.diagnostics === void 0 ? "🎛 DSH 控制台" : "⚠️ DSH 控制台打不开")
		},
		body: { elements }
	};
}
/**
* The card entity each chat owns, with strictly increasing update sequences.
*
* `cardkit.v1.card.update` rejects a sequence that is not greater than the last
* one accepted, so the counter has to live exactly as long as the entity.
* Keeping it in one place also makes the two decisions — "no entity yet, create
* one" and "entity exists, update it" — impossible to get out of sync.
*/
function createConsoleCardStore() {
	const byChat = /* @__PURE__ */ new Map();
	return {
		planFor(chatId) {
			const entity = byChat.get(chatId);
			if (entity === void 0) return { kind: "create" };
			return {
				kind: "update",
				cardId: entity.cardId,
				sequence: entity.sequence + 1
			};
		},
		created(chatId, cardId) {
			byChat.set(chatId, {
				cardId,
				sequence: 0
			});
		},
		updated(chatId, sequence) {
			const entity = byChat.get(chatId);
			if (entity === void 0) return;
			byChat.set(chatId, {
				cardId: entity.cardId,
				sequence
			});
		},
		forget(chatId) {
			byChat.delete(chatId);
		}
	};
}
/**
* Identify a 2.0 form submit from its button `name`.
*
* A `form_action_type: 'submit'` button does NOT echo its `value` back — the
* callback carries `action.name` (the button's unique name) and the form's
* fields under `action.formValue`. This package's question cards are built on
* exactly that contract. Reading only `action.value` here is why both dropdowns
* looked like they could not switch at all: the callback arrived but nothing
* recognised it.
* @param name - `action.name` as the channel SDK hands it over.
* @returns the section/op the submit means, or undefined for other buttons.
*/
function panelSubmitAction(name) {
	if (name === void 0 || !name.startsWith("panel-submit-")) return void 0;
	const section = name.slice(13);
	if (section !== "model" && section !== "workspace") return void 0;
	return {
		section,
		op: "set"
	};
}
/**
* The value one submitted form carries.
*
* A section's form holds exactly one input control, so the sole value is that
* control's answer whatever its name turned out to be. But the VALUE SHAPE is
* not guaranteed: this package's proven 2.0 question card sees a multi-select
* report an array while a text input reports a string. Accept both — reading
* only strings here would leave a dropdown submission empty with no error at
* all, which is exactly the "the switch does nothing" failure this bridge has
* already paid for once.
* @param formValue - `action.formValue` as the channel SDK hands it over.
* @returns the value, or undefined when nothing was submitted.
*/
function panelFormValue(formValue) {
	if (formValue === void 0) return void 0;
	for (const value of Object.values(formValue)) {
		if (typeof value === "string" && value !== "") return value;
		if (Array.isArray(value)) {
			const first = value.find((item) => typeof item === "string" && item !== "");
			if (first !== void 0) return first;
		}
	}
}
/**
* Everything one card interaction reported, reduced to the value it carries.
*
* Two places to look, because the platform has two:
*
* - `formValue` — the whole set of interactive values, which is what a JSON 2.0
*   `form` submit produces.
* - `option` — the chosen option of ONE component, which is what a bare
*   `select_static` reports when no form wraps it (and JSON 1.0 has no form).
*
* Reading only `formValue` would leave every dropdown submission empty on a 1.0
* card, and the failure would look like "the switch does nothing" rather than
* like a field name being wrong.
* @param action - the card action's payload fields.
* @returns the chosen value, or undefined when the click carried none.
*/
function panelSubmitted(action) {
	return panelFormValue(action.formValue) ?? (typeof action.option === "string" && action.option !== "" ? action.option : void 0);
}
/**
* Turn one card interaction into the effect it means.
*
* Every refusal names what was wrong, because a button that silently does
* nothing is indistinguishable from a bridge that is broken.
* @param action - the parsed button/form payload.
* @param submitted - the value its form carried, when it was a form submit.
* @returns the effect the bridge should perform.
*/
function resolvePanelAction(action, submitted) {
	if (action.section === "actions") {
		if (action.op === "refresh") return { kind: "refresh" };
		if (action.op === "new-session") return { kind: "new-session" };
		return {
			kind: "invalid",
			reason: `不认识的动作 ${action.op}`
		};
	}
	if (action.section === "model" && action.op === "set") {
		if (submitted === void 0) return {
			kind: "invalid",
			reason: "没有拿到选择的模型"
		};
		const slash = submitted.indexOf("/");
		if (slash <= 0 || slash === submitted.length - 1) return {
			kind: "invalid",
			reason: "这个模型标识看不懂"
		};
		return {
			kind: "set-model",
			provider: submitted.slice(0, slash),
			model: submitted.slice(slash + 1)
		};
	}
	if (action.section === "workspace" && action.op === "set") {
		if (submitted === void 0) return {
			kind: "invalid",
			reason: "没有拿到选择的工作区"
		};
		return {
			kind: "set-workspace",
			path: submitted
		};
	}
	return {
		kind: "invalid",
		reason: `不认识的面板节 ${action.section}`
	};
}
//#endregion
//#region lib/types/schedule-watchdog.js
/**
* Which scheduled tasks the host has let slip.
*
* The host's own schedule driver is supposed to fire a task when its
* `scheduledAt` arrives. In practice it does not: the delivery log shows a
* 09:00 task landing at 15:06, and every other backlogged task landing in the
* same minute — the driver catches up on some later event rather than on the
* clock. A task whose moment passed while the process was up stays unsent until
* something else happens to nudge it.
*
* The bridge cannot dispatch a task itself; dispatching means starting an agent
* turn, which belongs to the host. What it CAN do is notice, and put a "run it
* now" in front of the human. This module is the noticing half: pure, testable,
* no filesystem and no clock of its own.
*
* "Overdue" is deliberately narrow — active, timed, past due, and with no
* delivery recorded for that exact occurrence. Anything wider would nag about
* tasks the human paused or about occurrences the host did deliver.
* @module dsh-lark-bridge/schedule-watchdog
*/
/** How far back the bridge is willing to surface a missed occurrence. */
const DEFAULT_OVERDUE_WINDOW_MS = 864e5;
/**
* How late an occurrence may be before it counts as missed.
*
* 调度器本来就会晚几十秒到一两分钟才真正触发（它靠后续事件追赶，不是到点就发）。
* 把这点延误叫「漏发」是噪音——2026-11-10 那条「已经晚了 0 分钟」的卡片就是这事。
*
* 默认 **5 分钟**：运营方 2026-11-13 要求「晚了 5 分钟才提醒」——2 分钟的容差把
* 一次正常的晚触发报成了漏发。可用 `overdueToleranceMinutes` 调整。
*/
const OVERDUE_TOLERANCE_MS = 3e5;
/**
* The newest delivery a row recorded, from either place it stores one.
*
* `deliveryHistory.records` is authoritative when present: on an `every` row the
* top-level `lastDelivery` can lag behind it.
* @param row - the stored task row.
* @returns the newest recorded delivery, or undefined.
*/
function lastRecordedDelivery(row) {
	let best = row.lastDelivery;
	let bestAt = best?.deliveredAt === void 0 ? void 0 : Date.parse(best.deliveredAt);
	for (const candidate of row.deliveryHistory?.records ?? []) {
		const at = candidate.deliveredAt === void 0 ? void 0 : Date.parse(candidate.deliveredAt);
		if (at === void 0) continue;
		if (bestAt === void 0 || at > bestAt) {
			best = candidate;
			bestAt = at;
		}
	}
	return best;
}
/**
* List the occurrences the host should have delivered and did not.
*
* Two shapes of row, two answers:
*
* - **One-shot** (`after`): delivered only when a record names this exact
*   occurrence. Comparing "is there any delivery at all" would hide every miss
*   on a repeating task after its first successful run.
* - **`every`**: `scheduledAt` is the NEXT firing and moves forward each time
*   one lands, so "record.scheduledAt was delivered" is unanswerable — after any
*   early delivery (a restart catching up, a manual re-run) the top-level
*   record no longer names the upcoming instant at all. The row was announced
*   as overdue forever on 2026-11-10 for exactly this reason. What is decidable
*   is whether the instant has already been overtaken: a firing at or after it
*   means it was covered, and the next one is still ahead.
*
* @param tasks - rows keyed by id, as stored.
* @param now - current time in epoch ms.
* @param windowMs - how far back to look.
* @param toleranceMs - how late still counts as on time.
* @returns the overdue occurrences, oldest first.
*/
function overdueTasks(tasks, now, windowMs = DEFAULT_OVERDUE_WINDOW_MS, toleranceMs = OVERDUE_TOLERANCE_MS) {
	const found = [];
	for (const [key, row] of Object.entries(tasks)) {
		if (row.status !== "active") continue;
		const record = row.record;
		if (record === void 0 || record.scheduledAt === void 0) continue;
		const due = Date.parse(record.scheduledAt);
		if (!Number.isFinite(due)) continue;
		const overdueMs = now - due;
		if (overdueMs <= toleranceMs) continue;
		if (overdueMs > windowMs) continue;
		if (record.everySeconds === void 0) {
			if (lastRecordedDelivery(row)?.scheduledAt === record.scheduledAt) continue;
		} else if (isOvertaken(row, due)) continue;
		const id = record.id ?? key;
		const sessionId = row.target?.sessionId ?? row.sessionId;
		found.push({
			id,
			title: record.title ?? id,
			prompt: record.prompt ?? "",
			...sessionId === void 0 ? {} : { sessionId },
			scheduledAt: record.scheduledAt,
			overdueMs
		});
	}
	return found.sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
}
/**
* Whether a repeating row's instant has already been covered.
*
* Each firing is recorded with the instant it belonged to. On an `every` row
* that instant may be one the row has since moved past, but the FACT that a
* firing belongs to an instant at or after `due` is what matters: the cadence
* reached it. A record only ever gets older than `due` when several firings
* were skipped — which is a genuine gap and must still be announced.
* @param row - the stored task row.
* @param due - the instant currently recorded as next.
* @returns true when some recorded firing covers `due`.
*/
function isOvertaken(row, due) {
	for (const candidate of row.deliveryHistory?.records ?? []) {
		const at = candidate.scheduledAt === void 0 ? void 0 : Date.parse(candidate.scheduledAt);
		if (at !== void 0 && at >= due) return true;
	}
	const top = row.lastDelivery?.scheduledAt === void 0 ? void 0 : Date.parse(row.lastDelivery.scheduledAt);
	return top !== void 0 && top >= due;
}
/**
* The chat one bound session id belongs to.
*
* Bridge session ids carry their chat: `feishu-oc_xxx:round` or a plain
* `oc_xxx` facet. A row that names no session has no chat to surface in — the
* caller decides what to do with that, this only reports it.
* @param sessionId - a session id from the schedule row.
* @returns the chat id, or undefined when the id carries none.
*/
function chatOfSession(sessionId) {
	if (sessionId === void 0) return void 0;
	const chat = (sessionId.startsWith("feishu-") ? sessionId.slice(7) : sessionId).split(":")[0];
	return chat === void 0 || chat === "" ? void 0 : chat;
}
/** The card-button payload the bridge uses to run a missed occurrence. */
const OVERDUE_ACTION = "dsh-lark-bridge/schedule-overdue";
/**
* Narrow an arbitrary card-action value to this plugin's overdue payload.
* @param value - raw button value from a card action event.
* @returns the typed payload, or undefined for foreign card actions.
*/
function overdueActionValue(value) {
	if (typeof value !== "object" || value === null) return void 0;
	const record = value;
	if (record.kind !== "dsh-lark-bridge/schedule-overdue") return void 0;
	if (typeof record.key !== "string" || typeof record.sessionId !== "string") return void 0;
	return {
		kind: OVERDUE_ACTION,
		key: record.key,
		sessionId: record.sessionId
	};
}
/** `37 分钟` / `2 小时` — lateness a reader can judge without arithmetic. */
function describeLateness(ms) {
	const minutes = Math.round(ms / 6e4);
	if (minutes < 60) return `${minutes} 分钟`;
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	return rest === 0 ? `${hours} 小时` : `${hours} 小时 ${rest} 分钟`;
}
/**
* Render a scheduled instant the way a human reads it.
*
* `scheduledAt` is an ISO UTC string. Printing it raw produced
* 「本应在 2026-11-10T04:00:00.000Z 执行，已经晚了 44 分钟」 — the reader sees
* 04:00 while their clock says 12:44, so the two halves of the sentence look
* contradictory. Render in the machine's local zone and keep the offset.
* @param iso - the stored scheduled instant.
* @returns a local stamp, or the raw string when it cannot be parsed.
*/
function localDue(iso) {
	const at = Date.parse(iso);
	return Number.isFinite(at) ? messageTimeStamp(at) ?? iso : iso;
}
/**
* Build the card that surfaces one missed occurrence.
*
* It offers a button rather than acting: running the task means starting an
* agent turn, which is the host's authority, and a task the human scheduled for
* 09:00 being started at 15:06 is exactly the kind of thing somebody may want to
* decline.
* @param task - the overdue occurrence.
* @param chatId - the chat the card lands in.
* @returns a Feishu card object.
*/
function overdueCard(task, chatId) {
	const key = `${task.id}@${task.scheduledAt}`;
	return {
		config: { wide_screen_mode: true },
		header: {
			template: "orange",
			title: {
				tag: "plain_text",
				content: "⏰ 定时任务漏发了"
			}
		},
		elements: [{
			tag: "div",
			text: {
				tag: "lark_md",
				content: `**${task.title}**\n本应在 ${localDue(task.scheduledAt)} 执行，已经晚了 ${describeLateness(task.overdueMs)}。`
			}
		}, {
			tag: "action",
			actions: [{
				tag: "button",
				text: {
					tag: "plain_text",
					content: "现在执行"
				},
				type: "primary",
				value: {
					kind: OVERDUE_ACTION,
					key,
					sessionId: task.sessionId ?? `feishu-${chatId}`
				}
			}]
		}]
	};
}
//#endregion
//#region lib/types/overdue-seen.js
/**
* Which overdue occurrences the bridge has already told the human about.
*
* The watchdog used to keep this in a plain in-memory Set. That survives a
* long-running process but not a deploy: every restart re-announced the same
* backlog, so a restart looked like "why is it telling me this again". A miss
* is worth one notice per occurrence, not one per process lifetime.
*
* @module dsh-lark-bridge/overdue-seen
*/
/** The harness home, matching the other bridge state files. */
function seenHome(home) {
	return home ?? process.env.DSH_HOME ?? path.join(process.env.HOME ?? homedir(), ".dsh");
}
/** Where the notices are recorded. */
function seenFile(home) {
	return path.join(seenHome(home), "lark-bridge-overdue.json");
}
/**
* Read the recorded notices, dropping ones older than the retention window.
* A missing or corrupt file reads as empty — a bad state file must never stop
* the watchdog from noticing a real miss.
* @param now - current epoch ms.
* @param keepMs - how long a notice stays relevant.
* @param home - override for tests.
*/
function readSeen(now, keepMs, home) {
	let raw;
	try {
		raw = readFileSync(seenFile(home), "utf8");
	} catch {
		return {};
	}
	try {
		const parsed = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
		const live = {};
		for (const [key, at] of Object.entries(parsed)) if (typeof at === "number" && Number.isFinite(at) && now - at <= keepMs) live[key] = at;
		return live;
	} catch {
		return {};
	}
}
/**
* Record one occurrence as surfaced. Atomic rename so a crash mid-write leaves
* the previous file intact rather than a truncated one.
* @param seen - the current notices.
* @param key - the occurrence key (`id@scheduledAt`).
* @param now - epoch ms to record.
* @param home - override for tests.
*/
function markSeen(seen, key, now, home) {
	seen[key] = now;
	const file = seenFile(home);
	try {
		mkdirSync(path.dirname(file), { recursive: true });
		const tmp = `${file}.${process.pid}.tmp`;
		writeFileSync(tmp, JSON.stringify(seen), "utf8");
		renameSync(tmp, file);
	} catch {}
}
//#endregion
//#region lib/types/questions.js
/**
* The model-to-human question flow as a Feishu card.
*
* dsh's `ctx.userQuestions` seam pauses a tool call until a human answers;
* the UI side is a single registered provider. This module is that provider
* for the bridge: the model's `ask_user_question` becomes an interactive
* Feishu card, the human's click or typed text resolves the pending promise,
* and the structured answer rides back into the agent loop as the tool result
* — the exact round trip the Web UI's question composer performs.
*
* The card is CardKit JSON 2.0, because only 2.0 has a form container: that is
* what lets one click both choose and submit, and what carries the free-text
* answer back as `action.formValue`. Every answerable question is its own
* `form` (they cannot nest and cannot sit inside a column), so a batch of
* questions is a batch of independent forms, each settling on its own and
* leaving a receipt behind.
*
* Untrusted model text (question/detail/option labels) rides `plain_text`
* elements only — never markdown — so nothing it writes can inject card
* markup or a link.
* @module dsh-lark-bridge/questions
*/
/**
* Every control on a question card submits its form, so a single press is the
* whole interaction and whatever was typed rides along with it.
*
* Its identity travels in the element `name`, which CardKit requires to be
* card-globally unique and always echoes back as `action.name` — unlike
* `behaviors.value`, which a form submission is not guaranteed to surface.
* The name encodes an 8-hex token for the whole request plus the question
* index and the control kind:
*
* - `q<token>f<i>` — the question's form container
* - `q<token>a<i>` — its free-text input
* - `q<token>o<i>_<j>` — option `j` of a single-select question
* - `q<token>m<i>` — the multi-select dropdown of a multi-select question
* - `q<token>c<i>` — submit a multi-select question's checked options
* - `q<token>t<i>` — submit the typed text alone
* - `q<token>s<i>` — skip the question
*/
const CONTROL = /^q([0-9a-f]{8})([faomcts])(\d+)(?:_(\d+))?$/;
/**
* Parse one element name back into the control it identifies.
* @param name - the `action.name` a form submission carries.
* @returns the typed control, or undefined for a name this plugin did not write.
*/
function controlRef(name) {
	if (name === void 0) return void 0;
	const match = CONTROL.exec(name);
	if (match === null) return void 0;
	const [, token, kind, index, option] = match;
	if (token === void 0 || kind === void 0 || index === void 0) return void 0;
	return {
		token,
		kind,
		index: Number(index),
		...option === void 0 ? {} : { option: Number(option) }
	};
}
/**
* 一张卡片能有多大：**实测 150KB**（`im/v1/messages` 的 `interactive` content，
* UTF-8 字节），不是文档里写的 30KB。
*
* 2026-11-12 用真机二分：149.3KB 接受，151.3KB 起回
* `230025 The length of the message content reaches its limit`。留 10KB 余量，
* 取 140KB。
*
* 这是**唯一**的截断来源——选项文字、提问正文、上下文一律按原文送，只有整张卡
* 真放不下时才动刀（运营方要求：不要按字数截，飞书能放多长就放多长，原文完整
* 最重要）。
*/
const CARD_MAX_BYTES = 143360;
/** 整卡超限、不得不截时，截断处留下的说明。 */
const OVER_BUDGET_NOTE = "…（超出飞书单卡上限，余下内容见会话记录）";
/** How many option buttons share one row before wrapping. */
const OPTIONS_PER_ROW = 3;
/** The input's ceiling; CardKit caps `max_length` at 1000. */
const ANSWER_MAX_CHARS = 1e3;
/** A `plain_text` element: the only text form untrusted model output may take. */
function plainText(content) {
	return {
		tag: "plain_text",
		content
	};
}
/**
* 收集卡片里所有可截断的文本载体（`plain_text` / `lark_md` 的 `content`），
* 以便整卡超限时直接改它们的字符串。
* @param node - any node of the card tree.
* @param out - the holders found so far.
*/
function collectTextHolders(node, out) {
	if (Array.isArray(node)) {
		for (const item of node) collectTextHolders(item, out);
		return;
	}
	if (node === null || typeof node !== "object") return;
	const record = node;
	if (typeof record.content === "string" && (record.tag === "plain_text" || record.tag === "lark_md")) out.push(record);
	for (const value of Object.values(record)) collectTextHolders(value, out);
}
/**
* 把整张卡片压到飞书的消息体上限以内。
*
* 只在这一步才截断，而且**从最长的文本开始让位**：按钮上的「跳过」「确认选择」
* 这类短词必须完整，选项与提问的长句是超限时唯一动得起的地方。每次截断都在
* 行尾留一句说明，读者不会以为自己看到的是全文。
* @param card - the card as built.
* @param budget - UTF-8 bytes the serialized card may take.
* @returns the same card object, shrunk in place when it had to be.
*/
function fitCardPayload(card, budget = CARD_MAX_BYTES) {
	let bytes = Buffer.byteLength(JSON.stringify(card), "utf8");
	if (bytes <= budget) return card;
	const holders = [];
	collectTextHolders(card, holders);
	/** 当前文本（去掉可能已经加过的说明），供反复收缩用。 */
	const base = (holder) => {
		const text = holder.content;
		return text.endsWith(OVER_BUDGET_NOTE) ? text.slice(0, -21) : text;
	};
	const apply = (holder, keep, from) => {
		holder.content = keep >= from.length ? from : `${from.slice(0, keep)}${OVER_BUDGET_NOTE}`;
	};
	const floor = 40;
	for (let index = 0; index < holders.length && bytes > budget; index += 1) {
		const holder = holders[index];
		const original = base(holder);
		if (original.length <= floor) continue;
		let low = floor;
		let high = original.length;
		let best = floor;
		while (low <= high) {
			const mid = Math.floor((low + high) / 2);
			apply(holder, mid, original);
			if (Buffer.byteLength(JSON.stringify(card), "utf8") <= budget) {
				best = mid;
				low = mid + 1;
			} else high = mid - 1;
		}
		apply(holder, best, original);
		bytes = Buffer.byteLength(JSON.stringify(card), "utf8");
	}
	return card;
}
/** What one question's answer reads as on a settled card. */
function receiptLine(settlement) {
	const picked = settlement.selected.join("、");
	if (settlement.custom !== void 0 && settlement.custom !== "") return picked === "" ? settlement.custom : `${picked} · ${settlement.custom}`;
	return picked === "" ? "已跳过" : picked;
}
/** `HH:mm` in the host's own zone — the receipt says when it was answered. */
function clockNow() {
	return (/* @__PURE__ */ new Date()).toLocaleTimeString("zh-CN", {
		hour: "2-digit",
		minute: "2-digit",
		hour12: false
	});
}
/**
* The value token a multi-select option reports back.
*
* The submission carries option VALUES, not labels, so the value has to lead
* back to the label the host answer needs — the option index does that without
* betting on labels being unique or value-safe.
* @param index - the option's position in the question.
* @returns the value the dropdown reports for that option.
*/
function optionValue(index) {
	return `o${index}`;
}
/**
* Render the consequence notes that sit above a question's choices.
*
* CardKit buttons and dropdown entries carry a single plain-text line, so an
* option's `description` cannot ride the control; it is listed here instead,
* one row per described option, in the same order as the controls below.
* Options without a description contribute nothing — an empty row would only
* cost height. A multi-select question keeps the same rows: a dropdown hides
* the labels too, and those notes are then the only place the consequences are
* readable at all.
* @param question - the question being rendered.
* @returns one row per described option.
*/
function optionNotes(question) {
	const rows = [];
	for (const option of question.options ?? []) {
		if (option.description === void 0 || option.description === "") continue;
		rows.push({
			tag: "div",
			text: plainText(`${option.label} —— ${option.description}`)
		});
	}
	return rows;
}
/** One row of option-submit buttons, for a single-select question. */
function optionRow(question, token, index, from) {
	return {
		tag: "column_set",
		horizontal_spacing: "small",
		columns: (question.options ?? []).slice(from, from + OPTIONS_PER_ROW).map((option, offset) => ({
			tag: "button",
			name: `q${token}o${index}_${from + offset}`,
			form_action_type: "submit",
			type: from + offset === 0 ? "primary" : "default",
			text: plainText(option.label)
		})).map((button) => ({
			tag: "column",
			width: "auto",
			elements: [button]
		}))
	};
}
/**
* The multi-select question's choice control.
*
* A button cannot express "tick several, then confirm" — one press submits —
* so the options move into CardKit's `multi_select_static` dropdown, which
* holds the ticks until the form's confirm button submits them. The labels
* live inside the collapsed dropdown, which is why {@link optionNotes} above it
* stops being optional once a question goes multi-select.
* @param question - the question whose options become the dropdown entries.
* @param token - the request token every element name starts with.
* @param index - the question's position in the request.
* @returns the dropdown element.
*/
function optionDropdown(question, token, index) {
	return {
		tag: "multi_select_static",
		name: `q${token}m${index}`,
		type: "default",
		width: "fill",
		required: false,
		placeholder: plainText("点这里勾选，可以多选"),
		options: (question.options ?? []).map((option, position) => ({
			text: plainText(option.label),
			value: optionValue(position)
		}))
	};
}
/**
* Render one question as a self-contained form.
*
* The typed answer is the escape hatch beside the choices, never a competing
* mode: submitting a choice carries whatever text was typed along with it,
* and 「提交文字」 exists only for the case where no choice fits. 「跳过」 is a
* real skip — an empty `selected` and no `custom` — which the host reads as
* "proceed on your judgement", not as a cancellation.
*
* A multi-select question swaps its option buttons for a dropdown plus a
* 「确认选择」 button; everything else about the form is identical.
* @param question - the question to render.
* @param token - the request token every element name starts with.
* @param index - the question's position in the request.
* @returns the form container, preceded by its question and context rows.
*/
function questionForm(question, token, index) {
	const elements = [];
	elements.push({
		tag: "div",
		text: plainText(question.question)
	});
	if (question.header !== void 0 && question.header !== "") elements.push({
		tag: "div",
		text: plainText(`分组 · ${question.header}`)
	});
	if (question.detail !== void 0 && question.detail !== "") elements.push({
		tag: "div",
		text: plainText(question.detail)
	});
	elements.push(...optionNotes(question));
	const options = question.options ?? [];
	const multi = question.multiSelect === true && options.length > 0;
	const choice = [];
	if (multi) choice.push(optionDropdown(question, token, index));
	else for (let from = 0; from < options.length; from += OPTIONS_PER_ROW) choice.push(optionRow(question, token, index, from));
	const submit = multi ? [{
		tag: "button",
		name: `q${token}c${index}`,
		form_action_type: "submit",
		type: "primary",
		text: plainText("确认选择")
	}] : [{
		tag: "button",
		name: `q${token}t${index}`,
		form_action_type: "submit",
		type: "default",
		text: plainText("提交文字")
	}];
	const form = [
		{
			tag: "input",
			name: `q${token}a${index}`,
			input_type: "multiline_text",
			rows: 2,
			auto_resize: true,
			max_rows: 6,
			max_length: ANSWER_MAX_CHARS,
			required: false,
			placeholder: plainText(options.length === 0 ? "请输入你的回答" : "或者直接告诉我（可留空）")
		},
		...choice,
		{
			tag: "column_set",
			horizontal_align: "right",
			horizontal_spacing: "small",
			columns: [{
				tag: "column",
				width: "auto",
				elements: submit
			}, {
				tag: "column",
				width: "auto",
				elements: [{
					tag: "button",
					name: `q${token}s${index}`,
					form_action_type: "submit",
					type: "default",
					text: plainText("跳过")
				}]
			}]
		}
	];
	elements.push({
		tag: "form",
		name: `q${token}f${index}`,
		direction: "vertical",
		vertical_spacing: "small",
		elements: form
	});
	return elements;
}
/** What one question's row reads as once it is settled. */
function receiptRow(question, settlement) {
	return {
		tag: "div",
		text: plainText(`✅ ${question.question}\n${receiptLine(settlement)} · ${settlement.at}`)
	};
}
/**
* Build the whole card for one request, from whatever is settled so far.
*
* Rebuilding the card is what makes the receipt work: an answered question
* becomes a line of record while the remaining forms stay live. It does mean
* a partial submission resets text typed into a sibling form, which is the
* price of CardKit updating a card whole rather than per element.
* @param questions - the request's questions.
* @param token - the request token every element name starts with.
* @param settled - answers recorded so far, keyed by question id.
* @param done - whether every question is settled.
* @returns a Feishu card object for `send({ card })` / `updateCard`.
*/
function questionCard(questions, token, settled, done) {
	const elements = [];
	questions.forEach((question, index) => {
		if (index > 0) elements.push({ tag: "hr" });
		const settlement = settled.get(question.id);
		if (settlement === void 0) elements.push(...questionForm(question, token, index));
		else elements.push(receiptRow(question, settlement));
	});
	return fitCardPayload({
		schema: "2.0",
		config: { width_mode: "fill" },
		header: {
			template: done ? "green" : "blue",
			title: plainText(done ? "已回答" : "需要你的回答")
		},
		body: { elements }
	});
}
/**
* Read the typed answer out of a form submission.
*
* A question form holds exactly one text input, so the sole STRING value is
* the answer text whatever the input's name turned out to be. A multi-select
* dropdown reports its values as an array, which is a choice and not typed
* text — skipping non-strings is what keeps the two apart.
* @param formValue - `action.formValue` as the channel SDK hands it over.
* @returns the trimmed text, or '' when nothing was typed.
*/
function typedAnswer(formValue) {
	if (formValue === void 0) return "";
	for (const value of Object.values(formValue)) if (typeof value === "string") return value.trim();
	return "";
}
/**
* Read the checked options out of a multi-select submission.
*
* Values arrive as `o<index>` tokens (see {@link optionValue}); a token that
* names no option of the question — a card built by an older bridge, a stale
* click — is dropped rather than guessed at.
* @param question - the question the submission answers.
* @param formValue - `action.formValue` as the channel SDK hands it over.
* @returns the checked option labels, in the order the options are declared.
*/
function checkedLabels(question, formValue) {
	if (formValue === void 0) return [];
	const options = question.options ?? [];
	const picked = /* @__PURE__ */ new Set();
	for (const value of Object.values(formValue)) {
		if (!Array.isArray(value)) continue;
		for (const item of value) {
			if (typeof item !== "string") continue;
			const index = /^o(\d+)$/.exec(item)?.[1];
			if (index === void 0) continue;
			const position = Number(index);
			if (options[position] !== void 0) picked.add(position);
		}
	}
	return [...picked].sort((a, b) => a - b).map((position) => options[position].label);
}
function createQuestionProvider(port, chatFor, restart) {
	const pending = /* @__PURE__ */ new Map();
	/** 落盘一份待回答，重启后还能接回来；没有钩子就只是纯内存。 */
	const remember = (token, chatId, sessionId, messageId, questions) => {
		restart?.remember({
			token,
			chatId,
			sessionId,
			...messageId === void 0 ? {} : { messageId },
			questions: questions.map((question) => ({
				id: question.id,
				question: question.question,
				...question.options === void 0 ? {} : { options: question.options.map((option) => ({ label: option.label })) }
			})),
			askedAt: (/* @__PURE__ */ new Date()).toISOString()
		});
	};
	const provider = { async ask(request) {
		const token = randomUUID().replace(/-/g, "").slice(0, 8);
		const sessionId = request.agent?.session.id;
		const chat = sessionId === void 0 ? void 0 : chatFor(sessionId);
		if (chat === void 0 || sessionId === void 0) return { answers: request.questions.map((q) => ({
			id: q.id,
			selected: [],
			custom: "[会话不可用]"
		})) };
		let sent;
		try {
			sent = await port.send(chat.chatId, { card: questionCard(request.questions, token, /* @__PURE__ */ new Map(), false) });
		} catch {
			return { answers: request.questions.map((q) => ({
				id: q.id,
				selected: [],
				custom: "[无法发送问题]"
			})) };
		}
		return new Promise((resolve) => {
			pending.set(token, {
				chatId: chat.chatId,
				...sent.messageId === void 0 ? {} : { messageId: sent.messageId },
				questions: request.questions,
				resolve,
				settled: /* @__PURE__ */ new Map()
			});
			remember(token, chat.chatId, sessionId, sent.messageId, request.questions);
			request.signal?.addEventListener("abort", () => {
				const item = pending.get(token);
				if (item === void 0) return;
				pending.delete(token);
				restart?.forget(token);
				item.resolve({ answers: item.questions.map((q) => ({
					id: q.id,
					selected: [],
					custom: "[已取消]"
				})) });
			}, { once: true });
		});
	} };
	/**
	* Record one control's answer and settle the request once every question
	* has one.
	*
	* A skipped question is an answer too: it resolves that question as
	* `selected: []` with no `custom`, which the host reports to the model as
	* "the user explicitly skipped this" rather than as a cancellation.
	* @param evt - the card action event.
	* @param ref - the control the event's element name identified.
	* @param item - the pending request it belongs to.
	* @returns the toast to show the clicker.
	*/
	const settle = (evt, ref, item) => {
		const question = item.questions[ref.index];
		if (question === void 0 || ref.kind === "f" || ref.kind === "a" || ref.kind === "m") return { toast: {
			type: "info",
			content: "该问题已失效"
		} };
		const text = typedAnswer(evt.action.formValue);
		const at = clockNow();
		if (ref.kind === "o") {
			const option = (question.options ?? [])[ref.option ?? -1];
			if (option === void 0) return { toast: {
				type: "info",
				content: "该选项已失效"
			} };
			item.settled.set(question.id, {
				selected: [option.label],
				...text === "" ? {} : { custom: text },
				at
			});
		} else if (ref.kind === "c") {
			const picked = checkedLabels(question, evt.action.formValue);
			if (picked.length === 0 && text === "") return { toast: {
				type: "warning",
				content: "还没有勾选，可以多选"
			} };
			item.settled.set(question.id, {
				selected: picked,
				...text === "" ? {} : { custom: text },
				at
			});
		} else if (ref.kind === "t") {
			if (text === "") return { toast: {
				type: "warning",
				content: "还没有输入内容"
			} };
			item.settled.set(question.id, {
				selected: [],
				custom: text,
				at
			});
		} else item.settled.set(question.id, {
			selected: [],
			at
		});
		const done = item.settled.size === item.questions.length;
		const remaining = item.questions.length - item.settled.size;
		const answered = questionCard(item.questions, ref.token, item.settled, done);
		if (!done) return {
			toast: {
				type: "success",
				content: `已回答，还有 ${remaining} 个问题`
			},
			card: {
				type: "raw",
				data: answered
			}
		};
		pending.delete(ref.token);
		restart?.forget(ref.token);
		item.resolve({ answers: item.questions.map((q) => {
			const settlement = item.settled.get(q.id);
			if (settlement === void 0) return {
				id: q.id,
				selected: []
			};
			return {
				id: q.id,
				selected: [...settlement.selected],
				...settlement.custom === void 0 ? {} : { custom: settlement.custom }
			};
		}) });
		return {
			toast: {
				type: "success",
				content: "回答已提交"
			},
			card: {
				type: "raw",
				data: answered
			}
		};
	};
	/**
	* 重启前发出、现在才被点的提问。
	*
	* 内存里那份待回答随进程死了，但磁盘上还留着原问题：把用户这一下变成一句
	* 「重启前你问过 X，我答 Y」送回同一个会话，agent 就能接着做，而不是让人对着
	* 一张点了没反应的卡发呆。
	* @param ref - 控件名解出来的引用（token + 选项下标）。
	* @param evt - 卡片事件，表单提交带 `formValue`。
	* @returns 提示语；找不到落盘记录时 undefined（交给后面的处理器）。
	*/
	const restoredAnswer = (ref, evt) => {
		const entry = restart?.find?.(ref.token);
		if (entry === void 0) return void 0;
		const asked = entry.questions[ref.index];
		const options = asked?.options ?? [];
		const typed = typedAnswer(evt.action.formValue);
		const labels = (evt.action.formValue === void 0 ? [] : Object.values(evt.action.formValue)).flatMap((value) => Array.isArray(value) ? value : []).filter((value) => typeof value === "string").map((value) => /^o(\d+)$/.exec(value)?.[1]).filter((value) => value !== void 0).map((value) => options[Number(value)]?.label).filter((value) => value !== void 0);
		let said = "";
		if (ref.kind === "o") said = options[ref.option ?? -1]?.label ?? "";
		else if (ref.kind === "c") said = [...labels, ...typed === "" ? [] : [typed]].join("、");
		else if (ref.kind === "t") said = typed;
		else if (ref.kind === "s") said = "跳过（按你的判断继续）";
		if (said === "") return { toast: {
			type: "info",
			content: "该问题已失效"
		} };
		restart?.answer?.(entry, `（重启前你问过：${asked?.question ?? "一个问题"}）\n我的回答：${said}`, evt.operator?.openId ?? "");
		restart?.forget(entry.token);
		return { toast: {
			type: "success",
			content: "已提交，按这个答案继续"
		} };
	};
	const handleCardAction = (evt) => {
		const ref = controlRef(evt.action.name);
		if (ref === void 0) return void 0;
		const item = pending.get(ref.token);
		if (item === void 0) return restoredAnswer(ref, evt);
		return settle(evt, ref, item);
	};
	return {
		provider,
		handleCardAction
	};
}
//#endregion
//#region lib/types/todo.js
/**
* The model's todo list as a live Feishu progress card.
*
* dsh's `todo_write` tool replaces the whole list on every call and appends a
* `todo/write` snapshot to the session log. This module renders those
* snapshots as one progress card per session: the first write sends the card,
* later writes update it in place, and a cleared or finished list settles it
* with a summary. The Web UI renders the same projection in its sidebar; the
* chat card is the equivalent surface for a messaging client.
* @module dsh-lark-bridge/todo
*/
function counts(todos) {
	let done = 0;
	let inProgress = 0;
	for (const item of todos) if (item.status === "completed") done += 1;
	else if (item.status === "in_progress") inProgress += 1;
	return {
		total: todos.length,
		done,
		inProgress
	};
}
/** Emoji per status, chosen from Feishu's supported reaction/emoji set. */
const STATUS_EMOJI = {
	pending: "⚪",
	in_progress: "🔵",
	completed: "✅"
};
/** How many todo rows one card may show before collapsing. */
const CARD_TODO_MAX_ROWS = 12;
/** Bound one untrusted todo line so it cannot inflate a card payload. */
function boundLine$1(text) {
	return text.length <= 120 ? text : `${text.slice(0, 119)}…`;
}
/**
* Build the progress card for one todo snapshot.
* @param todos - the latest whole list.
* @returns a Feishu card object for `send({ card })` / `updateCard`.
*/
function todoCard(todos) {
	const { total, done, inProgress } = counts(todos);
	const rows = todos.slice(0, CARD_TODO_MAX_ROWS).map((item) => ({
		tag: "div",
		text: {
			tag: "lark_md",
			content: `${STATUS_EMOJI[item.status]} ${boundLine$1(item.content)}`
		}
	}));
	const overflow = todos.length - rows.length;
	const elements = [{
		tag: "div",
		text: {
			tag: "lark_md",
			content: `**任务进度** ${done}/${total} 完成${inProgress > 0 ? ` · ${inProgress} 进行中` : ""}`
		}
	}, ...rows];
	if (overflow > 0) elements.push({
		tag: "note",
		elements: [{
			tag: "plain_text",
			content: `… 还有 ${overflow} 项`
		}]
	});
	return {
		config: { wide_screen_mode: true },
		header: {
			template: "blue",
			title: {
				tag: "plain_text",
				content: `📋 任务进度 ${done}/${total}`
			}
		},
		elements
	};
}
/**
* The bridge's todo renderer: first snapshot sends a card, later snapshots
* update it in place, and a session with no pending rows leaves the card with
* a "done" header.
* @param port - the transport used to send and update cards.
* @returns the renderer and its failure report hook.
*/
function createTodoRenderer(port, reportSendFailure, options = {}) {
	const cards = /* @__PURE__ */ new Map();
	for (const [sessionId, entry] of options.restored ?? []) cards.set(sessionId, {
		chatId: entry.chatId,
		messageId: entry.messageId,
		restored: true
	});
	const sendOrUpdate = async (sessionId, chatId, todos) => {
		const existing = cards.get(sessionId);
		const card = todoCard(todos);
		if (existing === void 0) {
			try {
				const sent = await port.send(chatId, { card });
				cards.set(sessionId, {
					chatId,
					messageId: sent.messageId
				});
				options.onCard?.(sessionId, chatId, sent.messageId);
			} catch (error) {
				reportSendFailure(error);
			}
			return;
		}
		if (existing.chatId !== chatId) {
			try {
				const sent = await port.send(chatId, { card });
				cards.set(sessionId, {
					chatId,
					messageId: sent.messageId
				});
				options.onCard?.(sessionId, chatId, sent.messageId);
			} catch (error) {
				reportSendFailure(error);
			}
			return;
		}
		try {
			await port.updateCard(existing.messageId, card);
		} catch (error) {
			if (existing.restored === true) {
				cards.delete(sessionId);
				try {
					const sent = await port.send(chatId, { card });
					cards.set(sessionId, {
						chatId,
						messageId: sent.messageId
					});
					options.onCard?.(sessionId, chatId, sent.messageId);
				} catch (retry) {
					reportSendFailure(retry);
				}
				return;
			}
			reportSendFailure(error);
		}
	};
	return {
		async handle(sessionId, chatId, todos) {
			await sendOrUpdate(sessionId, chatId, todos);
		},
		dispose() {
			cards.clear();
		}
	};
}
//#endregion
//#region lib/types/goal.js
/**
* The model's current goal as a live Feishu card.
*
* dsh's goal tools mutate the session's goal and append a `goal/change`
* snapshot event (whole-value replace: the newest snapshot is the current
* goal). This module renders those snapshots as one goal card per session:
* the first change sends the card, later changes update it in place, and a
* cleared goal (no snapshot) settles the card with a neutral header. The Web
* UI renders the same projection in its sidebar; the chat card is the
* equivalent surface for a messaging client.
* @module dsh-lark-bridge/goal
*/
/** Emoji and label per lifecycle phase. */
const PHASE_META = {
	active: {
		emoji: "🎯",
		label: "进行中"
	},
	paused: {
		emoji: "⏸️",
		label: "已暂停"
	},
	blocked: {
		emoji: "🚧",
		label: "受阻"
	},
	complete: {
		emoji: "✅",
		label: "已完成"
	}
};
/** Bound one untrusted line so it cannot inflate a card payload. */
function boundLine(text) {
	return text.length <= 160 ? text : `${text.slice(0, 159)}…`;
}
/** Marker distinguishing this plugin's goal buttons from other card actions. */
const GOAL_ACTION = "dsh-lark-bridge/goal";
/**
* Narrow an arbitrary card-action value to this plugin's goal payload.
* @param value - raw button value from a card action event.
* @returns the typed payload, or undefined for foreign card actions.
*/
function goalActionValue(value) {
	if (typeof value !== "object" || value === null) return void 0;
	const record = value;
	if (record.kind !== "dsh-lark-bridge/goal") return void 0;
	if (typeof record.sessionId !== "string" || record.sessionId === "") return void 0;
	if (record.operation !== "pause" && record.operation !== "resume" && record.operation !== "clear") return void 0;
	return {
		kind: GOAL_ACTION,
		sessionId: record.sessionId,
		operation: record.operation
	};
}
/**
* Build the goal card for one snapshot.
* @param goal - the current goal snapshot.
* @param sessionId - the session the buttons drive, carried in their values.
* @returns a Feishu card object for `send({ card })` / `updateCard`.
*/
function goalCard(goal, sessionId) {
	const meta = PHASE_META[goal.phase];
	const lines = [`**目标** ${boundLine(goal.objective)}`, `${meta.emoji} ${meta.label}`];
	if (goal.phase === "blocked" && goal.blockedReason?.message !== void 0 && goal.blockedReason.message !== "") lines.push(`原因：${boundLine(goal.blockedReason.message)}`);
	if (goal.maxGoalRounds !== void 0) lines.push(`轮次上限：${goal.maxGoalRounds}`);
	const button = (operation, text, type) => ({
		tag: "button",
		text: {
			tag: "plain_text",
			content: text
		},
		type,
		value: {
			kind: GOAL_ACTION,
			sessionId,
			operation
		}
	});
	const actions = [];
	if (goal.phase === "active") actions.push(button("pause", "⏸️ 暂停", "default"));
	else if (goal.phase === "paused" || goal.phase === "blocked") actions.push(button("resume", "▶️ 继续", "primary"));
	if (goal.phase !== "complete") actions.push(button("clear", "⏹ 清除", "danger"));
	return {
		config: { wide_screen_mode: true },
		header: {
			template: "turquoise",
			title: {
				tag: "plain_text",
				content: `${meta.emoji} 目标 ${meta.label}`
			}
		},
		elements: [{
			tag: "div",
			text: {
				tag: "lark_md",
				content: lines.join("\n")
			}
		}, ...actions.length === 0 ? [] : [{
			tag: "action",
			actions
		}]]
	};
}
/**
* The bridge's goal renderer: first snapshot sends a card, later snapshots
* update it in place, and a clear (operation `clear`) leaves the last card
* untouched — the goal is gone, so there is nothing to update.
* @param port - the transport used to send and update cards.
* @returns the renderer and its failure report hook.
*/
function createGoalRenderer(port, reportSendFailure, options = {}) {
	const cards = /* @__PURE__ */ new Map();
	for (const [sessionId, entry] of options.restored ?? []) cards.set(sessionId, {
		chatId: entry.chatId,
		messageId: entry.messageId,
		restored: true
	});
	const sendOrUpdate = async (sessionId, chatId, goal) => {
		const existing = cards.get(sessionId);
		const card = goalCard(goal, sessionId);
		if (existing === void 0 || existing.chatId !== chatId) {
			try {
				const sent = await port.send(chatId, { card });
				cards.set(sessionId, {
					chatId,
					messageId: sent.messageId
				});
				options.onCard?.(sessionId, chatId, sent.messageId);
			} catch (error) {
				reportSendFailure(error);
			}
			return;
		}
		try {
			await port.updateCard(existing.messageId, card);
		} catch (error) {
			if (existing.restored === true) {
				cards.delete(sessionId);
				try {
					const sent = await port.send(chatId, { card });
					cards.set(sessionId, {
						chatId,
						messageId: sent.messageId
					});
					options.onCard?.(sessionId, chatId, sent.messageId);
				} catch (retry) {
					reportSendFailure(retry);
				}
				return;
			}
			reportSendFailure(error);
		}
	};
	return {
		async handle(sessionId, chatId, change) {
			if (change.goal === void 0) return;
			await sendOrUpdate(sessionId, chatId, change.goal);
		},
		dispose() {
			cards.clear();
		}
	};
}
//#endregion
//#region lib/types/workflow.js
/**
* Workflow event shapes and the one line still posted as chat text.
*
* A run's progress is a CARD now (see `workflow-card.ts`), not a stream of
* lines: a fan-out is not a story, and one message per member is a wall to
* scroll past. What remains here are the event types the bridge mirrors and the
* narration line `workflow/log` still posts verbatim — a narration is something
* the workflow script chose to SAY, so it belongs in the chat rather than inside
* a card that gets rewritten under it.
* @module dsh-lark-bridge/workflow
*/
/** A workflow narration line (live `workflow/log` event). */
function workflowLogLine(message) {
	return `📝 ${message}`;
}
/** Shown when the call arguments carry no readable run name. */
const UNNAMED_RUN = "未命名";
/**
* Read the run name out of a `workflow` tool call's arguments.
*
* The card opens on `tool/call`, seconds before the durable run-start event
* arrives, so the name has to come from the call itself. The arguments are
* model-produced and untrusted: anything unparseable degrades to a neutral
* label rather than throwing into the event stream.
* @param argumentsJson - the raw arguments JSON the model produced.
* @returns the run name, or a neutral fallback.
*/
function workflowNameFromArguments(argumentsJson) {
	try {
		const name = JSON.parse(argumentsJson).meta?.name;
		if (typeof name !== "string") return UNNAMED_RUN;
		const trimmed = name.trim();
		return trimmed === "" ? UNNAMED_RUN : trimmed;
	} catch {
		return UNNAMED_RUN;
	}
}
//#endregion
//#region lib/types/workflow-card.js
/**
* One workflow run as one live card, instead of a line per event.
*
* A fan-out is not a story: 68 members produce 136 start/end events plus a
* phase and a closing line, and posting them as chat messages means the reader
* scrolls past a wall of "chunk-N.txt 启动…" to find the one fact they wanted —
* whether it is done, and what broke. Worse, the subagent channel was already
* announcing the same members under a different label, so every delegation was
* reported twice.
*
* So the chat gets ONE card per run, updated in place: the phase it is in, how
* many members have started / finished / failed, and the names of the failures.
* Updates are coalesced because a fan-out of eight settles inside a second and
* a card rewritten eight times a second is rate-limited by Feishu and unreadable
* anyway.
*
* The card deliberately keeps no member list. A reader does not scan 68 names;
* they ask "is it done" and "what broke". Everything else is arithmetic.
* @module dsh-lark-bridge/workflow-card
*/
/** `2m13s` / `45s` — a run's elapsed time, at the resolution a reader cares about. */
function formatDuration(ms) {
	const seconds = Math.max(0, Math.round(ms / 1e3));
	if (seconds < 60) return `${seconds}s`;
	const minutes = Math.floor(seconds / 60);
	const rest = seconds % 60;
	if (minutes < 60) return rest === 0 ? `${minutes}m` : `${minutes}m${rest}s`;
	return `${Math.floor(minutes / 60)}h${minutes % 60}m`;
}
/** The header line and template, which say at a glance whether to worry. */
function headline(state) {
	const name = `工作流「${state.name}」`;
	if (state.ended === void 0) return {
		title: `🧩 ${name}`,
		template: "blue"
	};
	switch (state.ended.reason) {
		case "completed": return {
			title: `✅ ${name}完成`,
			template: "green"
		};
		case "cancelled": return {
			title: `⏹️ ${name}已取消`,
			template: "grey"
		};
		case "error": return {
			title: `⚠️ ${name}出错`,
			template: "red"
		};
	}
}
/**
* Render one run's card.
*
* Order is deliberate: the phase answers "where is it", the counters answer
* "how far", and only then do the failures appear — a reader who sees a red
* count immediately wants the names, and a run with no failures stays two lines.
* @param state - the run as it currently stands.
* @param maxNamedFailures - how many failing members to name.
* @param now - the moment the card is drawn, for the elapsed time.
* @returns a Feishu card object for `send({ card })` / `updateCard`.
*/
function workflowCard(state, maxNamedFailures, now) {
	const { title, template } = headline(state);
	const elements = [];
	if (state.phase !== void 0 && state.phase !== "") elements.push({
		tag: "div",
		text: {
			tag: "lark_md",
			content: `**阶段** ${state.phase}`
		}
	});
	const counts = [`启动 ${state.started}`];
	if (state.completed > 0) counts.push(`✅ ${state.completed}`);
	if (state.failed > 0) counts.push(`❌ ${state.failed}`);
	if (state.cancelled > 0) counts.push(`⏹️ ${state.cancelled}`);
	elements.push({
		tag: "div",
		text: {
			tag: "lark_md",
			content: counts.join(" · ")
		}
	});
	if (state.failedLabels.length > 0) {
		const named = state.failedLabels.slice(0, maxNamedFailures);
		const list = state.failedLabels.length - named.length > 0 ? `${named.join("、")} 等 ${state.failedLabels.length} 个` : named.join("、");
		elements.push({
			tag: "div",
			text: {
				tag: "lark_md",
				content: `**失败** ${list}`
			}
		});
	}
	const elapsed = formatDuration((state.ended?.at ?? now) - state.beganAt);
	elements.push({
		tag: "note",
		elements: [{
			tag: "plain_text",
			content: state.ended === void 0 ? `进行中 · 已用 ${elapsed}` : `用时 ${elapsed}`
		}]
	});
	return {
		config: { wide_screen_mode: true },
		header: {
			template,
			title: {
				tag: "plain_text",
				content: title
			}
		},
		elements
	};
}
/**
* The card shown between "the model called `workflow`" and "the run opened".
*
* It exists because those two moments can be seconds or minutes apart: the
* durable run-start lands with the tool result. Keeping it deliberately bare —
* the name and a "starting" note — is the honest thing to show while nothing
* has actually happened yet.
*
* The elapsed counter is the one thing the bridge can know on its own. Every
* workflow event this host emits arrives in batches with the tool result, so
* between the opening and the run's own first frame the card would otherwise
* sit unchanged for minutes — and an unchanged card is indistinguishable from
* a hung one. A counter that ticks proves the turn is alive.
* @param name - the run name read from the call arguments, or a fallback.
* @param elapsedMs - how long the call has been running.
* @returns a Feishu card object.
*/
function openingCard(name, elapsedMs) {
	return {
		config: { wide_screen_mode: true },
		header: {
			template: "blue",
			title: {
				tag: "plain_text",
				content: `🧩 工作流「${name}」启动中`
			}
		},
		elements: [{
			tag: "note",
			elements: [{
				tag: "plain_text",
				content: `正在准备子任务… · 已等待 ${formatDuration(elapsedMs)}`
			}]
		}]
	};
}
/**
* The card shown when the tool call ended without a run ever opening.
*
* Grey rather than red: nothing ran, so there is nothing to be alarmed about —
* but the reader who just watched a "启动中" card deserves to be told it will
* not progress.
* @param name - the run name read from the call arguments, or a fallback.
* @returns a Feishu card object.
*/
function abandonedCard(name) {
	return {
		config: { wide_screen_mode: true },
		header: {
			template: "grey",
			title: {
				tag: "plain_text",
				content: `⏹️ 工作流「${name}」没有启动`
			}
		},
		elements: [{
			tag: "note",
			elements: [{
				tag: "plain_text",
				content: "工具调用结束了，但没有收到工作流事件。"
			}]
		}]
	};
}
/**
* Build the coalescing workflow card writer.
* @param port - how to send and update the card.
* @param options - coalesce window, failure-name budget, failure reporting.
* @returns the card writer the bridge drives.
*/
function createWorkflowCard(port, options = {}) {
	const coalesceMs = options.coalesceMs ?? 1200;
	const maxNamedFailures = options.maxNamedFailures ?? 5;
	const onFailure = options.onFailure ?? (() => {});
	const runs = /* @__PURE__ */ new Map();
	/** One card per chat: a second run reuses and overwrites the first one's card. */
	const cards = /* @__PURE__ */ new Map();
	/** Chats whose `workflow` tool call opened a card the run has not claimed yet. */
	const openings = /* @__PURE__ */ new Map();
	/** When each opening card was put up, for its elapsed counter. */
	const openingBegan = /* @__PURE__ */ new Map();
	/** The elapsed-counter ticker per chat. */
	const openingTicks = /* @__PURE__ */ new Map();
	/** A run-start that never arrives must not leave an eternal "启动中" card. */
	const openingTimers = /* @__PURE__ */ new Map();
	/** Pending coalesced write per run. */
	const timers = /* @__PURE__ */ new Map();
	/** Serialises writes per chat so a slow update cannot land out of order. */
	const writing = /* @__PURE__ */ new Map();
	/** A write that arrived while another was in flight. */
	const again = /* @__PURE__ */ new Set();
	const clearTimer = (runId) => {
		const timer = timers.get(runId);
		if (timer === void 0) return;
		clearTimeout(timer);
		timers.delete(runId);
	};
	const clearOpening = (chatId) => {
		const timer = openingTimers.get(chatId);
		if (timer !== void 0) {
			clearTimeout(timer);
			openingTimers.delete(chatId);
		}
		const ticker = openingTicks.get(chatId);
		if (ticker !== void 0) {
			clearInterval(ticker);
			openingTicks.delete(chatId);
		}
		openingBegan.delete(chatId);
		openings.delete(chatId);
	};
	/**
	* Write one card, creating it the first time a chat is served.
	*
	* Writes are chained per chat because `send`/`updateCard` are independent
	* requests: without the chain a slow update can land AFTER the closing card
	* and resurrect a finished run as "进行中".
	*/
	const writeCard = (chatId, runId, card, final) => {
		const next = (writing.get(chatId) ?? Promise.resolve()).then(async () => {
			const slot = cards.get(chatId);
			if (slot === void 0) {
				const sent = await port.send(chatId, { card });
				cards.set(chatId, {
					messageId: sent.messageId,
					runId
				});
				return;
			}
			slot.runId = runId;
			if (port.updateCard === void 0) return;
			await port.updateCard(slot.messageId, card);
		}).catch((error) => {
			onFailure(error);
			if (final) cards.delete(chatId);
		}).finally(() => {
			if (writing.get(chatId) === next) writing.delete(chatId);
		});
		writing.set(chatId, next);
	};
	const write = (runId, state, final) => {
		writeCard(state.chatId, runId, workflowCard(state, maxNamedFailures, Date.now()), final);
	};
	const schedule = (runId, state) => {
		if (timers.has(runId)) return;
		const timer = setTimeout(() => {
			timers.delete(runId);
			if (again.has(state.chatId)) again.delete(state.chatId);
			write(runId, state, false);
		}, coalesceMs);
		timer.unref?.();
		timers.set(runId, timer);
	};
	return {
		opening(chatId, name) {
			for (const state of runs.values()) if (state.chatId === chatId) return;
			clearOpening(chatId);
			openings.set(chatId, name);
			const began = Date.now();
			openingBegan.set(chatId, began);
			writeCard(chatId, "", openingCard(name, 0), false);
			const ticker = setInterval(() => {
				if (openings.get(chatId) === void 0) return;
				writeCard(chatId, "", openingCard(name, Date.now() - began), false);
			}, 5e3);
			ticker.unref?.();
			openingTicks.set(chatId, ticker);
			const timer = setTimeout(() => {
				openingTimers.delete(chatId);
				if (openings.get(chatId) === void 0) return;
				clearOpening(chatId);
				writeCard(chatId, "", abandonedCard(name), true);
			}, 9e4);
			timer.unref?.();
			openingTimers.set(chatId, timer);
		},
		runStart(run, chatId) {
			if (runs.has(run.runId)) return;
			clearOpening(chatId);
			const state = {
				chatId,
				name: run.name,
				beganAt: Date.now(),
				started: 0,
				completed: 0,
				failed: 0,
				cancelled: 0,
				labels: /* @__PURE__ */ new Map(),
				failedLabels: []
			};
			runs.set(run.runId, state);
			write(run.runId, state, false);
		},
		phase(runId, title) {
			const state = runs.get(runId);
			if (state === void 0) return;
			state.phase = title;
			schedule(runId, state);
		},
		agentStart(agent) {
			const state = runs.get(agent.runId);
			if (state === void 0) return;
			state.started += 1;
			state.labels.set(agent.seq, agent.label);
			schedule(agent.runId, state);
		},
		agentEnd(agent) {
			const state = runs.get(agent.runId);
			if (state === void 0) return;
			if (agent.outcome === "completed") state.completed += 1;
			else if (agent.outcome === "failed") {
				state.failed += 1;
				const label = state.labels.get(agent.seq);
				state.failedLabels.push(label === void 0 ? `#${agent.seq}` : label);
			} else state.cancelled += 1;
			schedule(agent.runId, state);
		},
		runEnd(run) {
			const state = runs.get(run.runId);
			if (state === void 0) return;
			clearTimer(run.runId);
			state.ended = {
				reason: run.stopReason,
				at: Date.now()
			};
			runs.delete(run.runId);
			write(run.runId, state, true);
		},
		abandon(chatId) {
			const name = openings.get(chatId);
			if (name === void 0) return;
			clearOpening(chatId);
			writeCard(chatId, "", abandonedCard(name), true);
		},
		isActive(chatId) {
			for (const state of runs.values()) if (state.chatId === chatId) return true;
			return false;
		},
		dispose() {
			for (const chatId of /* @__PURE__ */ new Set([
				...openings.keys(),
				...openingTicks.keys(),
				...openingTimers.keys()
			])) clearOpening(chatId);
			for (const timer of timers.values()) clearTimeout(timer);
			timers.clear();
			runs.clear();
			cards.clear();
			again.clear();
		}
	};
}
//#endregion
//#region lib/types/first-contact.js
/**
* First-contact guide: when a brand-new chat session is created, send a short
* guide so a user who has never seen this bot knows what it is, what it can
* do, and what its permission posture is. Existing sessions (resumed across
* restarts) never get a second copy — the message fires only on `create`,
* not on `resume`.
*
* The guide is written from real first-use failures: a user who typed
* `/permission` with no argument saw a list and thought it was a menu to
* answer, and a user who never clicked an approval card watched the bot hang
* waiting for it. Both are covered explicitly below.
* @module dsh-lark-bridge/first-contact
*/
/**
* Derive the permission posture from the same environment knob dsh-base reads
* (`DSH_PERMISSION_MODE`, default `workspace-write`), so the guide always
* matches what the session actually enforces.
* @param env - process environment (injectable for tests).
* @returns the posture name, defaulting to `workspace-write`.
*/
function permissionPosture(env = process.env) {
	return env.DSH_PERMISSION_MODE ?? "workspace-write";
}
/**
* One sentence describing what the current posture means to the human in the
* chat.
*/
function postureLine(posture) {
	switch (posture) {
		case "danger-full-access": return "全自动模式：命令直接执行，不再逐条确认。它和你拥有同等文件权限，请只在你信任的环境使用。";
		case "read-only": return "只读模式：不会修改任何文件，但读取范围仍限工作区。";
		case "workspace-write": return "工作区模式：工作区内可写，工作区外的操作会弹卡片请你确认。";
		default: return `当前权限模式：${posture}。`;
	}
}
/**
* The commands every user needs on day one, with the exact invocation that
* works. Written to prevent the two real first-use failures: `/permission`
* without an argument (a status line, not a menu) and an unclicked approval
* card (the bot waits on it forever).
*/
function commandGuide(posture) {
	const lines = [
		"常用命令：",
		"- `/help` 查看全部命令 · `/manual` 完整使用说明",
		"- `/stop` 停止当前任务（卡住时用它）",
		"- `/plan` 先出计划再执行",
		"- `/permission <模式>` 切换权限：`read-only` / `workspace-write` / `danger-full-access`（注意：**不带参数只显示当前状态，不是选项菜单，不要等它让你选**）",
		"",
		"审批卡片：",
		"- 如果出现**卡片**（权限确认），点卡片上的按钮即可，不点它会一直等",
		"- 如果只是**一段文字**列了几个选项（如 \"available: a, b, c\"），那不是菜单——直接在输入框发对应的命令，例如 `/permission danger-full-access`"
	];
	if (posture === "danger-full-access") lines.splice(4, 0, "- 当前已是全自动模式（danger-full-access），命令不再逐条确认。");
	return lines.join("\n");
}
/**
* Render the first-contact guide for a brand-new session.
* @param posture - the deployment's permission posture.
* @param identity - optional leading clause naming the bot as Feishu names it
*   (e.g. `「MyBot」（本端：web · web）`), so the very first line answers
*   "who — and which endpoint of it — am I talking to".
* @returns the markdown message to send into the chat.
*/
function onboardingText(posture, identity) {
	return [
		identity === void 0 ? "**你好，我是跑在飞书里的编码智能体（DeepSeek Harness）。**" : `**你好，我是飞书上的${identity}，一个跑在 DeepSeek Harness 里的编码智能体。**`,
		"",
		"直接说你要做的事，我会调用工具（终端/文件/搜索等）去完成。",
		"",
		`权限：${postureLine(posture)}`,
		"",
		commandGuide(posture),
		"",
		pricingHumanLine(),
		"",
		"开始吧——发一句话试试。"
	].join("\n");
}
/** The first-contact message, as a plain object for `port.send({ markdown })`. */
function onboardingMessage(env = process.env, identity) {
	return { markdown: onboardingText(permissionPosture(env), identity) };
}
//#endregion
//#region lib/types/model-switch.js
/**
* 把「人嘴里的那个模型」解析成一个可切换的 route。
*
* 工具调用的输入是自然语言：「换成那个免费的」「用 deepseek 的 v4」「下一个」
* 「回到默认」。这里只做解析，不碰会话、不碰宿主——解析对不对是所有切换行为
* 共同的前提，而它恰好是可以脱离宿主单独验证的那一半。
*
* 三条规矩：
* - **绝不猜。** 用户说「那个便宜的」，解析不出来就说出来并列出候选，而不是
*   随便挑一个差不多的模型——切错模型的代价是一次跑错的请求，而且用户当时
*   看着屏幕以为已经切好了。
* - **唯一才命中。** 「v4」能唯一定位到 deepseek-official/deepseek-v4 就切；
*   同时命中两个 provider 时列出来让人选。
* - **相对序号可用。** 「下一个」「往上一个」按当前在清单里的位置走，这是模型
*   在对话里最常被要求的形式。
* @module dsh-lark-bridge/model-switch
*/
/** 复位到部署默认的说法。 */
const RESET_WORDS = [
	"default",
	"reset",
	"auto",
	"默认",
	"恢复默认",
	"回到默认",
	"部署默认",
	"不指定"
];
/** 相对位置的量。长的说法放前面：`上一个` 不能先被 `下一个` 之类的短词吃掉。 */
const RELATIVE = [
	{
		words: ["第一个", "first"],
		step: 0
	},
	{
		words: [
			"下一个",
			"next",
			"下面一个"
		],
		step: 1
	},
	{
		words: [
			"上一个",
			"previous",
			"prev",
			"上面一个"
		],
		step: -1
	}
];
/**
* 一个 entry 的几种叫法，全部小写，用于包含式匹配。
*
* 同一个模型在不同人口里是不同名字：id、显示名、`provider/id`、以及去掉
* provider 前缀后的显示名。全放进去，让「deepseek v4」「DeepSeek · V4」都能命中。
* @param entry - 清单里的一项。
* @returns 去重后的叫法，长的在前（长的更容易是唯一命中）。
*/
function aliases(entry) {
	const all = [
		`${entry.provider}/${entry.id}`,
		entry.id,
		entry.name,
		entry.description ?? ""
	];
	return [...new Set(all.map((alias) => alias.trim().toLowerCase()).filter((alias) => alias !== ""))].sort((left, right) => right.length - left.length);
}
/** 去噪：小写、压掉多余空白，方便逐字包含比较。 */
function normalize(text) {
	return text.trim().toLowerCase().replace(/\s+/g, " ");
}
/**
* 解析一次切换请求。
* @param input - 用户/模型给的原始说法；空串表示「单纯查清单」。
* @param entries - 当前可路由的模型清单，顺序即「下一个」的顺序。
* @param current - 当前生效的 `provider/model`，用于相对位置和「已是这个」判断。
* @returns 解析结果。
*/
function resolveModelRequest(input, entries, current) {
	const wanted = normalize(input);
	if (wanted === "") return {
		kind: "unknown",
		reason: "没有给出要切换到哪个模型",
		candidates: []
	};
	if (RESET_WORDS.includes(wanted)) return { kind: "reset" };
	const exact = entries.find((entry) => normalize(`${entry.provider}/${entry.id}`) === wanted);
	if (exact !== void 0) return {
		kind: "select",
		provider: exact.provider,
		model: exact.id,
		why: "完整 route 名"
	};
	const relative = RELATIVE.find((candidate) => candidate.words.some((word) => wanted.includes(word)));
	if (relative !== void 0) {
		const index = entries.findIndex((entry) => `${entry.provider}/${entry.id}` === current);
		const base = index < 0 ? 0 : index;
		const entry = entries[relative.step === 0 ? 0 : base + relative.step];
		if (entry === void 0) return {
			kind: "unknown",
			reason: `按当前位置往${relative.step > 0 ? "后" : "前"}已经到头了`,
			candidates: entries.map(listing)
		};
		return {
			kind: "select",
			provider: entry.provider,
			model: entry.id,
			why: "按当前位置的相对序号"
		};
	}
	const hits = /* @__PURE__ */ new Map();
	for (const entry of entries) for (const alias of aliases(entry)) {
		if (!wanted.includes(alias)) continue;
		const key = `${entry.provider}/${entry.id}`;
		const previous = hits.get(key);
		if (previous === void 0 || alias.length > previous.alias.length) hits.set(key, {
			provider: entry.provider,
			model: entry.id,
			alias
		});
	}
	const longest = Math.max(0, ...[...hits.values()].map((hit) => hit.alias.length));
	const best = [...hits.values()].filter((hit) => hit.alias.length === longest);
	if (best.length === 1) {
		const hit = best[0];
		return {
			kind: "select",
			provider: hit.provider,
			model: hit.model,
			why: `匹配「${hit.alias}」`
		};
	}
	if (best.length > 1) return {
		kind: "unknown",
		reason: `「${input.trim()}」能对上多个模型，请说得更具体`,
		candidates: best.map((hit) => `${hit.provider}/${hit.model}`)
	};
	const tokens = wanted.split(" ").filter((token) => token.length >= 2);
	const loose = entries.filter((entry) => tokens.length > 0 && tokens.every((token) => aliases(entry).some((alias) => alias.includes(token))));
	if (loose.length === 1) {
		const entry = loose[0];
		return {
			kind: "select",
			provider: entry.provider,
			model: entry.id,
			why: `按关键词逐词匹配`
		};
	}
	if (loose.length > 1) return {
		kind: "unknown",
		reason: `「${input.trim()}」能对上多个模型，请说得更具体`,
		candidates: loose.map((entry) => `${entry.provider}/${entry.id}`)
	};
	return {
		kind: "unknown",
		reason: `清单里没有和「${input.trim()}」对得上的模型`,
		candidates: entries.map(listing)
	};
}
/** 清单里一行怎么显示：`provider/id（名字）`。 */
function listing(entry) {
	return `${entry.provider}/${entry.id}（${entry.name}）`;
}
/**
* 说人话的档位：一句话对到档位意图，再由意图落到该 route 真有的档位上。
*
* 顺序有讲究——**强的说法放前面**：「不要想太多」里含「想」，但意思是关掉；
* 「多想想」里也含「想」，意思是加。所以先判否定与关闭，再判加强，再判减弱。
* 每条都是一组同义说法，命中即止，不做模糊打分：档位只有三四个，猜错一次就是
* 一整轮跑错力度，宁可不认。
*/
const EFFORT_PHRASES = [
	{
		want: "off",
		words: [
			"off",
			"关掉",
			"关闭",
			"不用思考",
			"别思考",
			"别想",
			"不要想",
			"不想思考",
			"别推理",
			"不要推理",
			"关闭思考",
			"关掉思考",
			"不思考",
			"省点",
			"省钱",
			"最省",
			"省钱模式",
			"快一点",
			"快点",
			"最快",
			"立即",
			"别磨叽",
			"不用想"
		]
	},
	{
		want: "min",
		words: [
			"low",
			"最低",
			"最小",
			"轻一点",
			"随便",
			"简单点",
			"粗略"
		]
	},
	{
		want: "max",
		words: [
			"max",
			"最高",
			"最大",
			"拉满",
			"全开",
			"全力",
			"使劲",
			"死磕",
			"狠狠想",
			"最大化"
		]
	},
	{
		want: "more",
		words: [
			"high",
			"多想想",
			"多想",
			"认真想",
			"好好想",
			"想清楚",
			"深入",
			"增强",
			"加一点",
			"提高",
			"厉害一点"
		]
	},
	{
		want: "less",
		words: [
			"少想",
			"简单想",
			"别想太多",
			"不要想太多",
			"降低",
			"减轻",
			"弱一点"
		]
	}
];
/** 档位低到高的大致顺序，用于「没有这一档时找最近的」。 */
const LEVEL_ORDER = [
	"off",
	"minimal",
	"low",
	"medium",
	"high",
	"max"
];
/**
* 把一句人话解析成档位意图。
* @param input - 原始说法。
* @returns 档位意图；`undefined` 表示「恢复默认」，`null` 表示没听懂。
*/
function effortIntent(input) {
	const wanted = normalize(input);
	if (wanted === "") return void 0;
	if ([
		"default",
		"reset",
		"auto",
		"不设",
		"默认",
		"自动",
		"恢复默认",
		"回到默认"
	].includes(wanted)) return void 0;
	for (const phrase of EFFORT_PHRASES) if (phrase.words.some((word) => wanted.includes(word))) return phrase.want;
	return null;
}
/**
* 在一条 route 声明的档位里挑出意图对应的那一档。
*
* 「没有这一档」时不是直接失败，而是往意图方向找最近的一档：模型只声明了
* `off/low/high/max` 时说「最高」，`max` 就是它；只说 `low/high` 时说「关掉」，
* 那只能给 `low` 并如实说明——拒绝会让「关掉思考」在这种模型上永远做不到。
* @param want - 档位意图（`undefined` = 恢复默认）。
* @param levels - 该 route 声明的档位。
* @returns 选中的档位，和是否做了降级说明；档位表为空时返回 undefined。
*/
function pickEffort(want, levels) {
	if (want === void 0) return { level: void 0 };
	if (levels.length === 0) return { level: void 0 };
	const byName = (name) => levels.find((level) => normalize(level) === name);
	if (want === "off") {
		const exact = byName("off") ?? byName("none");
		if (exact !== void 0) return { level: exact };
		const lowest = lowestLevel(levels);
		return {
			level: lowest,
			downgraded: `这个模型没有「关闭思考」这一档，已取最低的「${lowest}」`
		};
	}
	if (want === "max") {
		const exact = byName("max") ?? byName("high");
		if (exact !== void 0) return { level: exact };
		const highest = highestLevel(levels);
		return {
			level: highest,
			downgraded: `这个模型没有「最高」这一档，已取最高的「${highest}」`
		};
	}
	if (want === "min" || want === "less") {
		const exact = want === "min" ? byName("low") ?? byName("minimal") : byName("medium") ?? byName("low");
		return exact === void 0 ? { level: lowestLevel(levels) } : { level: exact };
	}
	const exact = byName("high") ?? byName("medium");
	return exact === void 0 ? { level: highestLevel(levels) } : { level: exact };
}
/** 按 LEVEL_ORDER 找最低的一档；不在顺序表里的取第一个。 */
function lowestLevel(levels) {
	let best = levels[0];
	let bestRank = rankOf(best);
	for (const level of levels) {
		const rank = rankOf(level);
		if (rank < bestRank) {
			best = level;
			bestRank = rank;
		}
	}
	return best;
}
/** 按 LEVEL_ORDER 找最高的一档。 */
function highestLevel(levels) {
	let best = levels[0];
	let bestRank = rankOf(best);
	for (const level of levels) {
		const rank = rankOf(level);
		if (rank > bestRank) {
			best = level;
			bestRank = rank;
		}
	}
	return best;
}
/** 一档在标准顺序里的位置；不认识的排中间。 */
function rankOf(level) {
	const index = LEVEL_ORDER.indexOf(normalize(level));
	return index < 0 ? 2 : index;
}
/**
* 解析思考强度：接受档位名，也接受「不设/自动」。
* @param input - 原始说法。
* @param levels - 该 route 声明的档位。
* @returns 档位 id；`undefined` 表示「不指定，交给适配器默认」，`null` 表示说了但说错了。
*/
function resolveEffort(input, levels) {
	const wanted = normalize(input);
	if (wanted === "") return void 0;
	if ([
		"default",
		"reset",
		"auto",
		"不设",
		"默认",
		"自动"
	].includes(wanted)) return void 0;
	const hit = levels.find((level) => normalize(level) === wanted);
	if (hit !== void 0) return hit;
	const want = effortIntent(input);
	if (want === null) return null;
	return pickEffort(want, levels).level;
}
//#endregion
//#region lib/types/feishu-tools.js
/**
* Native Feishu capabilities as agent-callable tools.
*
* The bridge already renders the agent TO the human; this module lets the
* agent act on Feishu itself — proactive messages into the current (or any
* known) chat, and the app's own cloud-drive space as a durable scratchpad.
* Both ride capabilities the channel already owns: outbound transport for
* messages, the FeishuCloud client (built for fleet arbitration/migration)
* for the drive. Tools follow the `send_file` factory pattern: plain
* definition objects, the outcome in the result, never a throw across the
* tool boundary.
* @module dsh-lark-bridge/feishu-tools
*/
/** Tool names, exported for tests and deny-list references. */
const FEISHU_NOTIFY_TOOL = "feishu_notify";
const FEISHU_DRIVE_WRITE_TOOL = "feishu_drive_write";
const FEISHU_DRIVE_READ_TOOL = "feishu_drive_read";
const FEISHU_DRIVE_LIST_TOOL = "feishu_drive_list";
const BIND_WORKSPACE_TOOL = "bind_workspace";
const SWITCH_MODEL_TOOL = "switch_model";
const asText = (value) => typeof value === "string" ? value : "";
/**
* The four definitions. `exec.agent.session.id` names the chat for
* `feishu_notify` the same way `send_file` resolves its delivery target.
*/
function createFeishuTools(deps) {
	const resolveChat = (exec, explicit) => {
		if (typeof explicit === "string" && explicit.trim() !== "") return explicit.trim();
		const sessionId = exec.agent?.session?.id;
		return sessionId === void 0 ? void 0 : deps.chatOfSession(sessionId);
	};
	const cloud = () => {
		if (deps.credentials === void 0) return void 0;
		return new FeishuCloud(deps.credentials, deps.fetchImpl);
	};
	return [
		{
			name: BIND_WORKSPACE_TOOL,
			description: "Bind THIS Feishu chat to a project directory, durably. The next `/new` in this chat starts there, so that directory's AGENTS.md is loaded — this is how a chat switches project memory. The running conversation keeps the directory it was created in, so tell the human to send /new. Pass dir=\"default\" to unbind and fall back to the deployment directory.",
			parameters: {
				type: "object",
				properties: { dir: {
					type: "string",
					description: "Absolute project directory, or \"default\" to unbind"
				} },
				required: ["dir"]
			},
			output: {
				schema: {
					type: "object",
					properties: {
						ok: { type: "boolean" },
						dir: { type: "string" },
						unbind: { type: "boolean" },
						note: { type: "string" },
						error: { type: "string" }
					},
					additionalProperties: false
				},
				render: (_args, value) => [{
					type: "text",
					text: value.ok ? value.note ?? `已绑定到 \`${value.dir ?? "?"}\`。` : `绑定失败：${value.error ?? "未知错误"}`
				}]
			},
			async execute(args, exec) {
				const chatId = resolveChat(exec, void 0);
				if (chatId === void 0) return {
					ok: false,
					error: "cannot resolve this chat"
				};
				if (deps.bindChatCwd === void 0) return {
					ok: false,
					error: "this deployment cannot rebind a chat workspace"
				};
				const raw = asText(args.dir).trim().replace(/^["']|["']$/g, "");
				if (raw === "") return {
					ok: false,
					error: "dir is required"
				};
				if (raw.toLowerCase() === "default") {
					await deps.bindChatCwd(chatId, null);
					return {
						ok: true,
						unbind: true,
						note: "已解除绑定：下一个 /new 回到部署目录。"
					};
				}
				const target = resolve(raw);
				let isDirectory = false;
				try {
					isDirectory = statSync(target).isDirectory();
				} catch {}
				if (!isDirectory) return {
					ok: false,
					error: `目录不存在或不是目录：${target}`
				};
				await deps.bindChatCwd(chatId, target);
				return {
					ok: true,
					dir: target,
					note: `已绑定到 ${target}：发 /new 开新对话，之后就在这个项目里工作。`
				};
			}
		},
		{
			name: FEISHU_NOTIFY_TOOL,
			description: "Send a message to a Feishu chat through the bridge transport — including a chat DIFFERENT from the one this turn runs in. Use it for proactive pings the human should see now: a long task hit a milestone, a scheduled job finished, a background subagent needs attention. Without chat_id it posts into the CURRENT chat; the text is Feishu markdown.",
			parameters: {
				type: "object",
				properties: {
					text: {
						type: "string",
						description: "Message body, Feishu markdown (post text)"
					},
					chat_id: {
						type: "string",
						description: "Target chat id; omit to send into the current chat"
					}
				},
				required: ["text"]
			},
			output: {
				schema: {
					type: "object",
					properties: {
						ok: { type: "boolean" },
						chat_id: { type: "string" },
						error: { type: "string" }
					},
					additionalProperties: false
				},
				render: (_args, value) => [{
					type: "text",
					text: value.ok ? `已发送到聊天 \`${value.chat_id ?? "?"}\`。` : `发送失败：${value.error ?? "未知错误"}`
				}]
			},
			async execute(args, exec) {
				const parsed = args;
				const text = asText(parsed.text);
				if (text.trim() === "") return {
					ok: false,
					error: "text 不能为空"
				};
				const chatId = resolveChat(exec, parsed.chat_id);
				if (chatId === void 0) return {
					ok: false,
					error: "无法确定目标聊天：当前会话未绑定聊天，且未传 chat_id"
				};
				try {
					await deps.port.send(chatId, { markdown: text });
					return {
						ok: true,
						chat_id: chatId
					};
				} catch (error) {
					return {
						ok: false,
						error: error instanceof Error ? error.message : String(error)
					};
				}
			}
		},
		{
			name: SWITCH_MODEL_TOOL,
			description: "Switch the model (and optionally the reasoning effort) of THIS conversation, in place. It takes effect on the very next request — no /new needed — and is recorded in the session so it survives a restart. Speak naturally: \"deepseek v4\", \"the free one\", \"下一个\", \"default\" to go back to the deployment default. It NEVER changes the deployment default (that is what /model does, and it only affects NEW sessions). Call it with action=\"list\" first when you do not know which models exist, so you can map what the human said onto a real id instead of guessing.",
			parameters: {
				type: "object",
				properties: {
					action: {
						type: "string",
						description: "\"list\" to just report the current model and the choices; \"switch\" (default) to change it"
					},
					model: {
						type: "string",
						description: "What to switch to, in the human's own words: an id, \"provider/model\", a name, \"下一个\", or \"default\""
					},
					effort: {
						type: "string",
						description: "Reasoning effort, in the human's own words too: a level (off / low / medium / high / max), \"关掉思考\" / \"多想想\" / \"最高\" / \"省点钱\" / \"恢复默认\". Give it WITHOUT `model` to change the effort and keep the current model. Omit it when switching models to use the new adapter's default."
					}
				},
				required: []
			},
			output: {
				schema: {
					type: "object",
					properties: {
						ok: { type: "boolean" },
						current: { type: "string" },
						effort: { type: "string" },
						models: {
							type: "array",
							items: { type: "string" }
						},
						note: { type: "string" },
						error: { type: "string" }
					},
					additionalProperties: false
				},
				render: (_args, value) => [{
					type: "text",
					text: value.ok ? value.note ?? `当前模型：${value.current ?? "?"}` : `切换失败：${value.error ?? "未知错误"}`
				}]
			},
			async execute(args, exec) {
				const deps2 = deps.modelSwitch;
				const sessionId = exec.agent?.session?.id;
				if (deps2 === void 0) return {
					ok: false,
					error: "本部署没有组合 llm 运行时，无法查询或切换模型"
				};
				if (sessionId === void 0 || sessionId === "") return {
					ok: false,
					error: "拿不到当前会话"
				};
				const parsed = args;
				const action = asText(parsed.action).trim().toLowerCase();
				const said = asText(parsed.model).trim();
				const entries = await deps2.list();
				const route = deps2.current(sessionId);
				const current = route.provider === void 0 || route.model === void 0 ? void 0 : `${route.provider}/${route.model}`;
				const models = entries.map((entry) => listing(entry));
				const routeLevels = await deps2.levels(route.provider, route.model);
				if (said === "" && asText(parsed.effort).trim() !== "") {
					if (route.provider === void 0 || route.model === void 0) return {
						ok: false,
						error: "还不知道本会话用哪个模型，等这轮请求跑完再试"
					};
					const want = effortIntent(asText(parsed.effort));
					if (want === null && !routeLevels.some((level) => level.toLowerCase() === asText(parsed.effort).trim().toLowerCase())) return {
						ok: false,
						error: `\`${current}\` 没有「${asText(parsed.effort)}」这一档。可选：${routeLevels.length > 0 ? routeLevels.map((level) => `\`${level}\``).join(" · ") : "该模型没声明档位"}`
					};
					const picked = pickEffort(want === null ? void 0 : want, routeLevels);
					deps2.applyEffort(sessionId, route.provider, route.model, picked.level);
					return {
						ok: true,
						...current === void 0 ? {} : { current },
						...picked.level === void 0 ? {} : { effort: picked.level },
						note: picked.level === void 0 ? `已恢复思考强度默认，下一步请求生效${picked.downgraded === void 0 ? "" : `（${picked.downgraded}）`}` : `思考强度已设为 \`${picked.level}\`，下一步请求生效${picked.downgraded === void 0 ? "" : `（${picked.downgraded}）`}`
					};
				}
				if (action === "list" || said === "" && asText(parsed.effort).trim() === "") return {
					ok: true,
					...current === void 0 ? {} : { current },
					models,
					note: `当前模型 ${current ?? "未知"}。可选：${models.join(" · ") || "清单为空"}`
				};
				const resolved = resolveModelRequest(said, entries, current);
				if (resolved.kind === "unknown") return {
					ok: false,
					error: `${resolved.reason}${resolved.candidates.length > 0 ? `\n可选：${resolved.candidates.join(" · ")}` : ""}`,
					...current === void 0 ? {} : { current },
					models
				};
				if (resolved.kind === "reset") {
					deps2.reset(sessionId);
					return {
						ok: true,
						note: "已回到部署默认模型（下一次请求生效，不用 /new）",
						models
					};
				}
				const target = `${resolved.provider}/${resolved.model}`;
				const levels = await deps2.levels(resolved.provider, resolved.model);
				const askedEffort = asText(parsed.effort);
				let effort;
				if (askedEffort.trim() !== "") {
					const picked = resolveEffort(askedEffort, levels);
					if (picked === null) return {
						ok: false,
						error: `\`${target}\` 没有「${askedEffort}」这一档。可选：${levels.length > 0 ? levels.map((level) => `\`${level}\``).join(" · ") : "该模型没声明档位"}`,
						models
					};
					effort = picked;
				}
				deps2.apply(sessionId, {
					provider: resolved.provider,
					model: resolved.model,
					...effort === void 0 ? {} : { reasoningEffort: effort }
				});
				return {
					ok: true,
					current: target,
					...effort === void 0 ? {} : { effort },
					note: `已切换为 ${target}（${resolved.why}），下一步请求即生效，不用 /new。`
				};
			}
		},
		{
			name: FEISHU_DRIVE_WRITE_TOOL,
			description: "Write (or overwrite) a text file in the Feishu app's own cloud-drive space — a durable spot reachable from any device with this Feishu app, independent of the workspace filesystem. Use it for handoff notes, fleet state, or artifacts the human wants to open inside Feishu.",
			parameters: {
				type: "object",
				properties: {
					name: {
						type: "string",
						description: "File name in the app drive space (e.g. notes.md)"
					},
					content: {
						type: "string",
						description: "Full text content to store"
					}
				},
				required: ["name", "content"]
			},
			output: {
				schema: {
					type: "object",
					properties: {
						ok: { type: "boolean" },
						name: { type: "string" },
						error: { type: "string" }
					},
					additionalProperties: false
				},
				render: (_args, value) => [{
					type: "text",
					text: value.ok ? `已写入飞书云空间：\`${value.name ?? "?"}\`。` : `写入失败：${value.error ?? "未知错误"}`
				}]
			},
			async execute(args) {
				const parsed = args;
				const name = asText(parsed.name);
				const content = typeof parsed.content === "string" ? parsed.content : "";
				if (name.trim() === "") return {
					ok: false,
					error: "name 不能为空"
				};
				const client = cloud();
				if (client === void 0) return {
					ok: false,
					error: "本端未配置飞书凭证，云空间不可用"
				};
				try {
					await client.putJson(name, content);
					return {
						ok: true,
						name
					};
				} catch (error) {
					return {
						ok: false,
						error: error instanceof Error ? error.message : String(error)
					};
				}
			}
		},
		{
			name: FEISHU_DRIVE_READ_TOOL,
			description: "Read one text file back from the Feishu app's cloud-drive space (the files `feishu_drive_write` stores). Returns null content when the name is unknown.",
			parameters: {
				type: "object",
				properties: { name: {
					type: "string",
					description: "File name in the app drive space"
				} },
				required: ["name"]
			},
			output: {
				schema: {
					type: "object",
					properties: {
						ok: { type: "boolean" },
						name: { type: "string" },
						content: { oneOf: [{ type: "string" }, { type: "null" }] },
						error: { type: "string" }
					},
					additionalProperties: false
				},
				render: (_args, value) => [{
					type: "text",
					text: value.ok ? `已读取 \`${value.name ?? "?"}\`（${value.content === null || value.content === void 0 ? 0 : value.content.length} 字符）。` : `读取失败：${value.error ?? "未知错误"}`
				}]
			},
			async execute(args) {
				const name = asText(args.name);
				if (name.trim() === "") return {
					ok: false,
					error: "name 不能为空"
				};
				const client = cloud();
				if (client === void 0) return {
					ok: false,
					error: "本端未配置飞书凭证，云空间不可用"
				};
				try {
					return {
						ok: true,
						name,
						content: await client.getJson(name)
					};
				} catch (error) {
					return {
						ok: false,
						error: error instanceof Error ? error.message : String(error)
					};
				}
			}
		},
		{
			name: FEISHU_DRIVE_LIST_TOOL,
			description: "List the files currently stored in the Feishu app's cloud-drive space.",
			parameters: {
				type: "object",
				properties: {}
			},
			output: {
				schema: {
					type: "object",
					properties: {
						ok: { type: "boolean" },
						files: {
							type: "array",
							items: {
								type: "object",
								properties: {
									name: { type: "string" },
									modifiedMs: { type: "number" }
								}
							}
						},
						error: { type: "string" }
					},
					additionalProperties: false
				},
				render: (_args, value) => [{
					type: "text",
					text: value.ok ? `云空间共 ${value.files?.length ?? 0} 个文件。` : `列出失败：${value.error ?? "未知错误"}`
				}]
			},
			async execute() {
				const client = cloud();
				if (client === void 0) return {
					ok: false,
					error: "本端未配置飞书凭证，云空间不可用"
				};
				try {
					return {
						ok: true,
						files: (await client.list()).map((file) => ({
							name: file.name,
							modifiedMs: file.modifiedMs
						}))
					};
				} catch (error) {
					return {
						ok: false,
						error: error instanceof Error ? error.message : String(error)
					};
				}
			}
		}
	];
}
/** The prompt section text for the tools above (composeChatAgent registers it). */
function feishuToolsPromptSection() {
	return "Channel-native Feishu tools are registered for you: `feishu_notify` posts a message into this chat (or any chat_id you pass) outside your normal reply flow — use it for proactive pings from long or scheduled work, not as a substitute for your reply. `feishu_drive_write` / `feishu_drive_read` / `feishu_drive_list` store and fetch text files in the Feishu app's own cloud space, which survives across devices and machines — use them for handoff notes and state that must outlive this workspace. `bind_workspace` binds THIS chat to a project directory durably: the next `/new` starts there and loads that directory's AGENTS.md, which is how a chat switches project memory. Call it when the human asks to move this conversation to another project. Note it writes the binding only — `/ws use <dir>` is the command that ALSO moves the running session in place, so prefer telling them to send that when they want this conversation itself to move right away. `switch_model` changes the model of THIS conversation in place — the very next request uses it, no `/new` — and accepts the human's own words (\"deepseek v4\", \"the free one\", \"下一个\", \"default\"). Use `action=\"list\"` when you do not know which models exist, instead of guessing an id. It deliberately does NOT touch the deployment default; that is `/model`, which only affects new sessions.";
}
//#endregion
//#region lib/types/bridge.js
/**
* The chat↔agent bridge: inbound Lark messages drive per-chat DSH agents,
* committed assistant output returns as chat messages, and host approval
* questions become interactive cards answered by button clicks.
* @module dsh-lark-bridge/bridge
*/
/** Marker distinguishing this plugin's approval buttons from other card actions. */
const APPROVAL_ACTION = "dsh-lark-bridge/approval";
/**
* Narrow an arbitrary card-action value to this plugin's approval payload.
* @param value - raw button value from a card action event.
* @returns the typed payload, or undefined for foreign card actions.
*/
function approvalActionValue(value) {
	if (typeof value !== "object" || value === null) return void 0;
	const record = value;
	if (record.kind !== APPROVAL_ACTION) return void 0;
	if (typeof record.id !== "string") return void 0;
	if (record.decision !== "allow" && record.decision !== "reject") return void 0;
	return {
		kind: APPROVAL_ACTION,
		id: record.id,
		decision: record.decision
	};
}
/**
* Build the interactive approval card for one permission question.
* @param toolName - the tool the question is about.
* @param reason - the asker's explanation, when it gave one.
* @param id - correlation id carried by both decision buttons.
* @returns a Feishu card object for `send({ card })`.
*/
function approvalCard(toolName, reason, command, id) {
	const untrusted = (label, value) => [{
		tag: "div",
		text: {
			tag: "lark_md",
			content: `**${label}**`
		}
	}, {
		tag: "div",
		text: {
			tag: "plain_text",
			content: value
		}
	}];
	return {
		config: { wide_screen_mode: true },
		header: {
			template: "orange",
			title: {
				tag: "plain_text",
				content: "DSH 操作审批"
			}
		},
		elements: [
			{
				tag: "div",
				text: {
					tag: "lark_md",
					content: `**工具**：\`${toolName}\``
				}
			},
			...command === void 0 ? [] : untrusted("将执行", command),
			...reason === void 0 || reason === "" ? [] : untrusted("模型说明", reason),
			{
				tag: "note",
				elements: [{
					tag: "plain_text",
					content: "批准前请确认上面的内容确实是你要执行的。"
				}]
			},
			{
				tag: "action",
				actions: [{
					tag: "button",
					text: {
						tag: "plain_text",
						content: "允许一次"
					},
					type: "primary",
					value: {
						kind: APPROVAL_ACTION,
						id,
						decision: "allow"
					}
				}, {
					tag: "button",
					text: {
						tag: "plain_text",
						content: "拒绝"
					},
					type: "danger",
					value: {
						kind: APPROVAL_ACTION,
						id,
						decision: "reject"
					}
				}]
			}
		]
	};
}
/** Card headline and color for each settled approval outcome. */
const SETTLED_CARD = {
	"allowed-once": {
		template: "green",
		text: "✅ 已允许执行一次"
	},
	"rejected": {
		template: "red",
		text: "⛔ 已拒绝"
	},
	"cancelled": {
		template: "grey",
		text: "⏹ 请求已撤回"
	},
	"unavailable": {
		template: "grey",
		text: "⏹ 无法作答"
	}
};
/**
* Build the static replacement card shown after an approval settles.
* @param toolName - the tool the question was about.
* @param outcome - the closed decision.
* @returns a Feishu card object for `updateCard`.
*/
function settledCard(toolName, outcome, decidedBy) {
	const look = SETTLED_CARD[outcome];
	return {
		config: { wide_screen_mode: true },
		header: {
			template: look.template,
			title: {
				tag: "plain_text",
				content: "DSH 操作审批"
			}
		},
		elements: [{
			tag: "div",
			text: {
				tag: "lark_md",
				content: `**工具**：\`${toolName}\`\n${look.text}`
			}
		}, ...decidedBy === void 0 ? [] : [{
			tag: "note",
			elements: [{
				tag: "plain_text",
				content: `操作人：${decidedBy}`
			}]
		}]]
	};
}
/** How long one tool-activity label may be before it is ellipsized. */
const ACTIVITY_LABEL_MAX_CHARS = 90;
/**
* Reduce one presentation title to a single safe card line: the value is
* model-influenced (a search pattern, a command) and rides a markdown card, so
* newlines and code fences — the two things that could restructure the card —
* come out, and the rest is bounded.
* @param title - the tool's own label for this call.
* @returns the label as one bounded line.
*/
/**
* 把 compaction 事件里的 seq 归类，好让聊天里那句提示说得出"修剪了什么"。
*
* 事件本身只带序号（`shadowedSeqs`），序号的含义只存在于会话日志里；
* 读不到的事件记进 `other`，不猜。
*/
function classifyShadowed(session, seqs) {
	const counts = {
		user: 0,
		assistant: 0,
		toolCall: 0,
		toolResult: 0,
		other: 0
	};
	for (const seq of seqs) switch (session.eventAt(seq)?.type) {
		case "user/message":
			counts.user += 1;
			break;
		case "assistant/message":
			counts.assistant += 1;
			break;
		case "tool/call":
			counts.toolCall += 1;
			break;
		case "tool/result":
			counts.toolResult += 1;
			break;
		default: counts.other += 1;
	}
	return counts;
}
function activityLabel(title) {
	const line = title.replace(/[\s`]+/g, " ").trim();
	return line.length <= ACTIVITY_LABEL_MAX_CHARS ? line : `${line.slice(0, 89)}…`;
}
/**
* Build the tool-call describer for one agent's view of the registry. Prefers
* the tool's own `presentCall` title — the label the host's own surfaces show,
* so a chat line says what a call does rather than repeating its name — then
* the model's `description` argument, then the bare name.
* @param tools - the host tool registry, when composed.
* @param scope - the viewing scope key holding this agent's tools.
* @returns a describer safe to call on every `tool/call` event.
*/
function createCallPresenter(tools, scope) {
	return (name, argumentsJson) => {
		let args;
		try {
			args = JSON.parse(argumentsJson);
		} catch {
			return { title: name };
		}
		try {
			const view = tools?.get(name, scope)?.presentCall?.(args);
			const title = view?.title;
			if (typeof title === "string" && title.trim() !== "") return {
				title: activityLabel(title),
				...typeof view?.kind === "string" ? { kind: view.kind } : {}
			};
		} catch {}
		const described = args?.description;
		return typeof described === "string" && described.trim() !== "" ? { title: `${name} · ${activityLabel(described)}` } : { title: name };
	};
}
/**
* Bound one untrusted value to what an approval card may carry.
* @param text - raw tool arguments as the model produced them.
* @returns the value, ellipsized when it exceeds the card's budget.
*/
function boundCardText(text, maxChars = DEFAULT_LIMITS.approvalArgChars) {
	return text.length <= maxChars ? text : `${text.slice(0, maxChars - 1)}…`;
}
/**
* Compose the parts of a chat agent's world this channel owns: the tools it
* must not call, and the prompt sentence that tells the model what to do
* instead. Both registrations are scoped to this one agent.
* @param agentCtx - the agent's scope context, inside creation `setup`.
* @param config - resolved plugin configuration.
*/
/**
* Compose one chat agent's channel-facing context: tool restrictions, the
* channel identity prompt, and the channel-owned `send_file` tool when the
* deployment offers file delivery.
* @param agentCtx - the agent's scoped Cordis context.
* @param config - resolved bridge configuration.
* @param extraTools - channel-owned tools to register on this agent's scope.
* @param runtimeDenied - the live denied-tool set shared across agents, when
* the bridge offers runtime `/tools` toggling; falls back to a frozen copy of
* `config.denyTools` when absent.
*/
function composeChatAgent(agentCtx, config, extraTools = [], runtimeDenied = void 0, identityClause) {
	const tools = agentCtx.tools ?? agentCtx.get("tools");
	for (const tool of extraTools) try {
		tools?.register(tool);
	} catch (error) {
		process.stderr.write(`dsh-lark-bridge: channel tool registration skipped (${String(error)})\n`);
	}
	if (config.denyTools.length > 0 || runtimeDenied !== void 0 && runtimeDenied.size > 0) {
		const denied = runtimeDenied ?? new Set(config.denyTools);
		agentCtx.get("tools")?.guard((execution) => denied.has(execution.name) ? `${execution.name} is unavailable in this chat channel: its answer would surface on a different interface. Ask the user directly in your reply instead, and continue when they answer.` : void 0);
	}
	const prompt = agentCtx.get("systemPrompt");
	const clause = identityClause?.();
	prompt?.section({
		name: "dsh-lark-bridge:identity",
		order: 120,
		text: (clause === void 0 ? "" : `你是飞书上的${clause}。`) + "You are a coding agent running inside a Feishu/Lark chat via the DeepSeek Harness host. The person you are talking to is the user of this chat, not a machine. Reply in the same language they write in. You have the full coding-agent toolset of the host: you can read and edit files, run commands, and work on projects in the workspace. When you need a decision or want to ask a clarifying question, write it directly in your reply — their next message is the answer, and the chat keeps the conversation going. Do not describe your own architecture or ask what kind of interface you are running on; you are simply the bot in this chat. When the user asks who you are, answer with the Chinese name above (if present) — never invent a different name."
	});
	prompt?.section({
		name: "dsh-lark-bridge:interaction",
		order: 150,
		text: "To ask a question or seek approval for a plan, write it in your reply — their next message is the answer. " + (config.denyTools.length > 0 ? `These tools are unavailable here: ${[...new Set(config.denyTools)].join(", ")}.` : "")
	});
	if (extraTools.some((tool) => tool.name === "feishu_notify")) prompt?.section({
		name: "dsh-lark-bridge:feishu-tools",
		order: 121,
		text: feishuToolsPromptSection()
	});
	prompt?.section({
		name: "dsh-lark-bridge:pricing",
		order: 122,
		text: pricingPromptLine()
	});
	prompt?.section({
		name: "dsh-lark-bridge:background-tasks",
		order: 130,
		text: "Long-running commands (builds, installs, setup scripts, anything that may take minutes): ALWAYS pass run_in_background=true to the shell/exec tool. The host JobRegistry tracks the job and the bridge automatically sends a completion notice with the output tail into this chat when it settles — you do NOT need to poll. NEVER wrap a command in `while pgrep ...; do sleep N; done; tail ...` or similar polling loops: the wrapper itself becomes the process that gets killed by the turn timeout, and the tail/echo after the loop never runs. If you need to check on a background job later, use `/jobs` or read the log file the command was told to write to — do not block a turn waiting."
	});
}
/**
* Whether a standby endpoint answers this line in the chat.
*
* The fleet is single-writer: only the arbitration-active endpoint replies,
* and a standby stays silent on ordinary traffic so a phone client never
* talks over the machine that is actually answering. Silence is wrong for the
* two READ-ONLY lines the user guide sends a puzzled operator to (`/help` and
* `/bot devices`) — their entire job is to say where the fleet is, so
* swallowing them turns a healthy standby into "the bot is dead". Everything
* with an effect (and all prose) still gets nothing, so answering can never
* make a standby a second executor of the same command.
* @param text - the inbound message text exactly as received.
* @returns whether this line deserves a standby notice.
*/
function standbyAnswers(text) {
	const line = text.trim();
	const name = commandName(line);
	if (name === "help") return true;
	if (name !== "bot") return false;
	return (line.slice(4).trim().split(/\s+/)[0] ?? "") === "devices";
}
/**
* Create an identified user message from one chat input. Group messages carry
* the sender so the model can tell voices apart; direct messages stay verbatim.
* @param msg - normalized inbound chat message.
* @returns a frozen user message for `agent.followup()`.
*/
function chatUserMessage(msg, images) {
	const text = [msg.chatType === "group" ? `${msg.senderName ?? msg.senderId}: ${msg.content}` : msg.content, ...images.notes].filter((line) => line !== "").join("\n");
	const content = [...text === "" ? [] : [{
		type: "text",
		text
	}], ...images.blocks];
	return Object.freeze({
		id: randomUUID(),
		role: "user",
		content: Object.freeze(content),
		source: Object.freeze({ kind: "user" })
	});
}
/**
* How much of a quoted message the model is shown.
*
* A quote can be an entire bot answer. Repeating it verbatim buys nothing the
* session history does not already hold, and a long one would push the actual
* question out of the model's attention — so the head, and a marker.
*/
/**
* How long this chat had been quiet before the current turn started.
*
* Keyed by session id and held for the life of the process. A restart forgets
* it, which is the honest behaviour: after a restart the agent genuinely
* cannot say how long the chat was quiet, and inventing "刚刚" would be a lie
* the model then reasons from. Read-and-write in one call so the gap is always
* measured from the previous turn, never from this one.
*/
const lastTurnStarted = /* @__PURE__ */ new Map();
/**
* How long the chat was quiet before this turn, as a phrase for the model.
*
* Only the GAP comes from here. The absolute time belongs to the message
* stamp beside it (`showMessageTime`), and saying the same instant twice put
* two timestamps three seconds apart at the top of every message — which
* leaves the model to guess which one is "now". One line, one time, one gap:
* the gap is the part the stamp cannot carry, and it is the part that
* actually changes behaviour. A model resuming after eight hours should
* re-check state it assumed; one resuming after three minutes should not
* spend a turn doing it.
* @param sessionId - the session this turn belongs to.
* @param now - epoch milliseconds at turn start.
* @returns the phrase (e.g. `4 分钟前`), or '' when the gap is unknown or
*   too small to be worth a word.
*/
function sessionGapPhrase(sessionId, now) {
	const previous = lastTurnStarted.get(sessionId);
	lastTurnStarted.set(sessionId, now);
	if (previous === void 0) return "";
	const gap = elapsedPhrase(now - previous);
	return gap === "刚刚" ? "" : gap;
}
/**
* Pull the readable text out of a card JSON whose shape may be 1.0 or 2.0.
*
* 飞书的卡片消息有两种结构：1.0 是 `title` + `elements`，2.0 是 `schema: "2.0"`
* + `header` + `body.elements`。这里的任务只有一个——把卡片里**人能看到的那几行字**
* 按阅读顺序取出来，拼成纯文本。
*
* 为什么不能直接用 `im.v1.message.get` 的默认返回：不带 `card_msg_content_type`
* 时，2.0 卡片会降级成 v1 占位（`[interactive card]` 就是这么来的），引用一块面板卡
* 时模型只拿到一个括号词组。带上 `user_card_content` 才拿得到原始 JSON。
*
* 取舍：这里只认 `plain_text` / `lark_md` / `markdown` 三种文本节点，其余结构一律
* 靠遍历找下去。卡片里本来就没有别的可读文字，认多了只会把样式当内容吐出来。
*
* @param card - the parsed card JSON (`body.content` of an interactive message).
* @param maxChars - how much text to keep; truncation is marked, never silent.
* @returns the readable text, '' when the card carries none.
*/
function cardText(card, maxChars = DEFAULT_LIMITS.quoteChars) {
	const lines = [];
	const seen = /* @__PURE__ */ new Set();
	const visit = (node) => {
		if (node === null || typeof node !== "object") return;
		if (seen.has(node)) return;
		seen.add(node);
		if (Array.isArray(node)) {
			for (const item of node) visit(item);
			return;
		}
		const obj = node;
		const tag = obj.tag;
		const content = obj.content;
		if ((tag === "markdown" || tag === "lark_md" || tag === "plain_text") && typeof content === "string") {
			const text = content.trim();
			if (text !== "") lines.push(text);
			return;
		}
		for (const value of Object.values(obj)) visit(value);
	};
	visit(card);
	const text = lines.join("\n").trim();
	if (text === "") return "";
	return text.length > maxChars ? `${text.slice(0, maxChars)}…（引用内容过长，已截断）` : text;
}
/**
* Render the message a chat message quotes back, as a block to prepend.
*
* 飞书的「引用」不是正文的一部分：入站事件只带 `parent_id`，被引用的那条要
* 另外调 `im.v1.message.get` 才能读到。不取它，模型看到的就是一句「这个你再
* 改改」加一片空白——它只能猜「这个」是什么，而人会以为它当然看得见。
*
* @param quoted - the referenced message, already fetched.
* @param maxChars - how much of its text to keep.
* @param showTime - whether to stamp when the quoted message was sent. A quote
*   read without its time turns "你引用的那条" into "whatever that was" — the
*   model cannot tell a reply to a two-minute-old message from a six-hour one.
* @returns the block and its trailing newline, or '' when there is nothing to show.
*/
function quotedPrefix(quoted, maxChars = DEFAULT_LIMITS.quoteChars, showTime = false) {
	if (quoted === void 0) return "";
	const body = quoted.content.trim();
	const who = quoted.senderName ?? quoted.senderId;
	const when = showTime ? messageTimeStamp(quoted.createTime) : void 0;
	const text = body !== "" ? body.length > maxChars ? `${body.slice(0, maxChars)}…（引用内容过长，已截断）` : body : quoted.resources.length > 0 ? "（这是一条图片/文件消息，没有文字内容）" : "（这条被引用的消息没有文字内容）";
	return `${when === void 0 ? `[引用 · ${who}]` : `[引用 · ${who} · ${when}]`}\n${text}\n[/引用]\n`;
}
/**
* SDK 读不懂卡片正文时的占位词。
*
* `@larksuite/channel` 的 `convertInteractive` 只认 `plain_text` / `lark_md` /
* `markdown` 三种节点；一个都提取不到就吐这个字符串。所以它出现等于「正文没读到」，
* 而不是「用户真的发了这几个字」——拿到它就该去补读原始卡片 JSON。
*/
const CARD_PLACEHOLDER = /^\[interactive card\]$/i;
/**
* 把引用到的卡片正文补进 `quoted.content`，其余字段原样保留。
*
* 为什么需要这一步：`fetchMessage` 走的是 `im.v1.message.get` 且**不带**
* `card_msg_content_type`，2.0 卡片只会返回降级后的 v1 占位，SDK 归一化后
* 就变成 `[interactive card]` —— 用户引用一张面板卡说「这个再改改」，模型
* 看到的全是同一个括号词组，根本不知道指的是哪张卡。带上 `user_card_content`
* 重读一次才拿得到原始 JSON。
*
* 只在「读回来的内容等于占位词」时才补读：普通文本消息一次就够，不额外发请求。
* 补读失败就退回原样——引用少一段正文，不能让整条消息发不出去。
*/
async function withCardText(quoted, messageId, fetchRaw) {
	if (quoted === void 0) return quoted;
	const body = quoted.content.trim();
	if (body !== "" && !CARD_PLACEHOLDER.test(body)) return quoted;
	if (fetchRaw === void 0) return quoted;
	try {
		const content = (await fetchRaw(messageId))[0]?.body?.content;
		if (typeof content !== "string" || content === "") return quoted;
		let parsed;
		try {
			parsed = JSON.parse(content);
		} catch {
			return {
				...quoted,
				content
			};
		}
		const text = cardText(parsed);
		if (text === "") return quoted;
		return {
			...quoted,
			content: text
		};
	} catch {
		return quoted;
	}
}
/**
* Choose the inbox boundary for one chat message (issue #5).
*
* A message that lands while a turn is running used to be queued
* unconditionally: the chat read the wait as a hang, and the only way to change
* direction was `/stop`, which throws the running turn's work away. `steer`
* lands the message at the running driver's next step boundary, so a
* correction takes effect inside the turn it corrects.
*
* An idle agent keeps the original semantics — an ordinary follow-up turn that
* opens one — whatever the policy says, because there is nothing to steer.
*
* A policy the host cannot honour (an agent double with no `steer`, a host old
* enough to predate it) degrades to `queue` and says so: the message must still
* arrive, one turn later.
*
* @param busy - whether a turn is running (`agent.status === 'running'`).
* @param policy - the deployment's `busyPolicy`.
* @param agent - the live agent, inspected for the boundary it accepts.
* @returns the policy to apply and the receipt line for it.
*/
function busyDelivery(busy, policy, agent) {
	if (!busy) return {
		policy: "queue",
		receipt: ""
	};
	if (policy === "steer") return typeof agent.steer === "function" ? {
		policy: "steer",
		receipt: "🎯 已插话：下一个 step 边界生效，当前进度保留；要立即中止请发 /stop。"
	} : {
		policy: "queue",
		receipt: "⚠️ 本宿主不支持中途插话（steer），已退回排队：当前任务完成后处理这条。"
	};
	if (policy === "inject") return typeof agent.inject === "function" ? {
		policy: "inject",
		receipt: "📎 已作为上下文注入：模型下一步会读到，不打断当前任务。"
	} : {
		policy: "queue",
		receipt: "⚠️ 本宿主不支持上下文注入（inject），已退回排队：当前任务完成后处理这条。"
	};
	return {
		policy: "queue",
		receipt: "⏳ 已排队：当前任务完成后自动处理这条。"
	};
}
/**
* Install the bridge on a scoped plugin context. Every registration is owned
* by the context's fiber: disposal disconnects the transport, disposes every
* agent this channel owns, and settles pending approvals as `'cancelled'`.
* @param ctx - scoped plugin context carrying the `agents` service.
* @param config - resolved plugin configuration.
* @param port - the transport to drive; production passes the real Lark channel.
* @param deps - injectable seams for tests; production leaves it empty.
*/
function installBridge(ctx, config, port, notify, authorization, deps = {}) {
	const rawPort = port;
	const replay = createReplayPort(port, (error) => {
		notify(`dsh-lark-bridge: replay flush failed: ${error instanceof Error ? error.message : String(error)}`);
	}, notify);
	const workflows = createWorkflowCard(replay, { onFailure: (error) => {
		notify(`dsh-lark-bridge: workflow card failed: ${error instanceof Error ? error.message : String(error)}`);
	} });
	const sendFileTool = createSendFileTool({ deliverBySession: async (sessionId, args) => {
		const binding = bySession.get(sessionId);
		if (binding === void 0) throw new Error(`会话 ${sessionId} 不在当前聊天`);
		return deliverFile(replay, binding.chatId, cwd, args);
	} });
	const deliverDeclaredFile = async (sessionId, path, caption) => {
		const binding = bySession.get(sessionId);
		if (binding === void 0) throw new Error(`会话 ${sessionId} 不在当前聊天`);
		return deliverFile(replay, binding.chatId, cwd, {
			path,
			...caption === void 0 || caption === "" ? {} : { caption }
		});
	};
	/**
	* Deliver a file a child session declared into the chat that owns it.
	*
	* A child runs in its own session, so the session is not the one bound to
	* the chat; the chat is found through the child mapping instead. A file
	* nobody can place is reported rather than dropped without a word.
	*/
	const deliverChildDeclaredFile = async (chatId, path, caption) => {
		await deliverFile(replay, chatId, cwd, {
			path,
			...caption === void 0 || caption === "" ? {} : { caption }
		});
	};
	const feishuTools = createFeishuTools({
		port: replay,
		chatOfSession: (sessionId) => bySession.get(sessionId)?.chatId,
		bindChatCwd: (chatId, dir) => bindChatCwd(chatId, dir),
		chatCwd: (chatId) => chatCwd(chatId),
		modelSwitch: {
			list: () => discoverModels(ctx.get("llm")),
			current: (sessionId) => {
				const wanted = effortOverrides.get(sessionId);
				const header = agents.get(sessionId)?.session.requestHeader?.()?.config;
				const provider = wanted?.provider ?? header?.provider;
				const model = wanted?.model ?? header?.model;
				return {
					...provider === void 0 ? {} : { provider },
					...model === void 0 ? {} : { model }
				};
			},
			levels: async (provider, model) => {
				return (await effortCatalog(ctx.get("llm"), provider, model)).levels.map((level) => level.id);
			},
			apply: (sessionId, selection) => {
				const session = agents.get(sessionId)?.session;
				if (session === void 0) return;
				effortOverrides.set(session, selection);
			},
			applyEffort: (sessionId, provider, model, effort) => {
				const session = agents.get(sessionId)?.session;
				if (session === void 0) return;
				effortOverrides.setEffort(session, {
					provider,
					model,
					...effort === void 0 ? {} : { reasoningEffort: effort }
				});
			},
			reset: (sessionId) => {
				const session = agents.get(sessionId)?.session;
				if (session === void 0) return;
				effortOverrides.clear(session);
			}
		},
		credentials: config.appId !== void 0 && config.appSecret !== void 0 ? {
			appId: config.appId,
			appSecret: config.appSecret,
			...config.domain !== void 0 ? { domain: config.domain } : {}
		} : void 0
	});
	/**
	* Who the human is talking to, as Feishu itself names the app — quoted by
	* the model's self-description and the first-contact guide so the identity
	* question is answered before it is asked (fleet UX: endpoints and even
	* separate deployments echo similar names; the form/profile suffix tells
	* same-app ends apart). Best-effort: a failed lookup only hides the name.
	*/
	let botName;
	if (config.appId !== void 0 && config.appSecret !== void 0) new FeishuCloud({
		appId: config.appId,
		appSecret: config.appSecret,
		...config.domain !== void 0 ? { domain: config.domain } : {}
	}).botInfo().then((info) => {
		botName = info.name;
	}).catch(() => {});
	/** One clause naming this bot and which endpoint is answering. */
	const identityClause = () => {
		const syncCtx = getSyncContext();
		const where = syncCtx === void 0 ? "" : `（本端：${syncCtx.form} · ${syncCtx.profile}）`;
		return botName === void 0 ? void 0 : `「${botName}」${where}`;
	};
	const restartStore = createRestartStore();
	const restoredState = restartStore.load();
	const runtimeDeniedTools = /* @__PURE__ */ new Set([...config.denyTools, ...restoredState.deniedTools]);
	const scheduleRegistry = /* @__PURE__ */ new Map();
	/** Sessions whose registry was already rebuilt from their own log. */
	const seededSchedules = /* @__PURE__ */ new Set();
	/**
	* One service record as a registry entry.
	*
	* Every optional field is copied only when the service reported it, so an
	* older host that knows nothing about wall-clock rules produces an entry the
	* renderer can still describe — it just has less to say. `createdAt` is
	* passed in because a refresh must keep the original creation instant
	* instead of restamping it to now.
	*/
	const entryFromRecord = (record, createdAt) => ({
		id: record.id,
		kind: record.kind,
		prompt: record.prompt,
		createdAt,
		...record.title === void 0 ? {} : { title: record.title },
		...record.everySeconds === void 0 ? {} : { everySeconds: record.everySeconds },
		...record.time === void 0 ? {} : { time: record.time },
		...record.timeZone === void 0 ? {} : { timeZone: record.timeZone },
		...record.weekdays === void 0 ? {} : { weekdays: record.weekdays },
		...record.expression === void 0 ? {} : { expression: record.expression },
		...record.scheduledAt === void 0 ? {} : { scheduledAt: record.scheduledAt },
		...record.state === void 0 ? {} : { state: record.state },
		...record.lastDelivery === void 0 ? {} : { lastDelivery: record.lastDelivery }
	});
	/**
	* Apply one `schedule/change` payload to a session's registry.
	*
	* `create` records, `delete` forgets, `dispatch` fires a one-shot (drop it)
	* or ticks a repeating schedule (keep it for the next round). Split out of
	* the event handler so the log replay below applies exactly the same rules —
	* two implementations of "what is still scheduled" is how the two drift.
	*
	* A historical event carries only the three legacy kinds and no title, so a
	* task first seen this way is later enriched by {@link refreshScheduleRegistry}
	* — the fields it cannot know are simply absent until then.
	*
	* @param byId - the session's registry.
	* @param data - the event payload.
	*/
	const applyScheduleChange = (byId, data) => {
		const id = data.schedule?.id ?? data.id;
		if (id === void 0) return;
		if (data.operation === "create" && data.schedule !== void 0) {
			const previous = byId.get(id);
			byId.set(id, {
				id,
				kind: data.schedule.kind,
				prompt: data.schedule.prompt,
				createdAt: previous?.createdAt ?? Date.now(),
				...data.schedule.title === void 0 ? {} : { title: data.schedule.title },
				...data.schedule.everySeconds === void 0 ? {} : { everySeconds: data.schedule.everySeconds }
			});
			return;
		}
		if (data.operation === "delete") byId.delete(id);
		else if (data.operation === "dispatch" && data.schedule?.kind === "after") byId.delete(id);
	};
	/**
	* Re-read one session's tasks from the host service, replacing the registry.
	*
	* `/schedules` answers "what is scheduled" and now also "when did it last
	* run" and "let me change it", so a process-lifetime cache filled by events
	* is not enough: a task created in another chat, or a delivery that just
	* happened, exists only in the service. The service is authoritative — a
	* record it no longer reports is gone, which is exactly right after a delete
	* from another surface.
	* @param sessionId - the session whose tasks to re-read.
	*/
	const refreshScheduleRegistry = async (sessionId) => {
		const store = ctx.get("schedule");
		if (store?.list === void 0) return;
		const records = await store.list({ sessionId });
		const enriched = await Promise.all(records.map(async (record) => {
			if (record.lastDelivery !== void 0 || store.history === void 0) return record;
			try {
				const latest = (await store.history({
					sessionId,
					id: record.id,
					limit: 1
				})).records?.[0];
				return latest === void 0 ? record : {
					...record,
					lastDelivery: latest
				};
			} catch {
				return record;
			}
		}));
		const previous = scheduleRegistry.get(sessionId);
		const byId = /* @__PURE__ */ new Map();
		const now = Date.now();
		for (const record of enriched) byId.set(record.id, entryFromRecord(record, previous?.get(record.id)?.createdAt ?? now));
		if (byId.size === 0) scheduleRegistry.delete(sessionId);
		else scheduleRegistry.set(sessionId, byId);
	};
	/**
	* Rebuild one session's schedule registry from its own log, once.
	*
	* The registry is fed by live `schedule/change` events, so a restart starts
	* empty — and a reminder created before this process booted never announces
	* itself again. That is not a corner case: a long-running deployment creates
	* reminders in one process and answers `/schedules` in the next, and the
	* command then reports "none" for reminders that are still firing.
	*
	* The schedule plugin owns the truth: its `list` is what actually fires, and
	* it survives restarts. The session log is only a fallback — it carries the
	* change events that happened to be appended, and a reminder created before
	* this process booted has none, which is exactly the case that broke.
	*
	* Either way the replay is silent on purpose: someone asking what is
	* scheduled must not be told again about every reminder ever created.
	*
	* @param session - the session to restore.
	*/
	const seedScheduleRegistry = async (session) => {
		if (seededSchedules.has(session.id)) return;
		seededSchedules.add(session.id);
		const byId = scheduleRegistry.get(session.id) ?? /* @__PURE__ */ new Map();
		const store = ctx.get("schedule");
		if (store?.list !== void 0) try {
			const records = await store.list({ sessionId: session.id });
			const now = Date.now();
			for (const record of records) byId.set(record.id, entryFromRecord(record, byId.get(record.id)?.createdAt ?? now));
			if (byId.size > 0) scheduleRegistry.set(session.id, byId);
			return;
		} catch {}
		for (let seq = 0; seq < session.seq; seq++) {
			const event = session.eventAt(seq);
			if (event === void 0 || !isScheduleChangeEvent(event)) continue;
			applyScheduleChange(byId, event.data);
		}
		if (byId.size > 0) scheduleRegistry.set(session.id, byId);
	};
	/**
	* Turn a non-mutating schedule result into a line the chat can act on.
	*
	* The host answers a refused mutation with a code rather than an exception:
	* "already deleted", "someone else changed it first", "that binding cannot be
	* edited". Passing the raw code through would be accurate and useless, so
	* each one is said in the words that tell the reader what to do next.
	*/
	function scheduleRefusal(result, verb) {
		switch (result.code) {
			case "schedule_not_found": return "任务已经不在了（可能刚被删除）";
			case "schedule_conflict": return "任务刚被改动过（可能刚好触发了一次投递），稍后再试一次";
			case "schedule_ended": return "任务已经结束，改不了；需要的话重新建一个";
			case "subagent_session": return "这个任务绑在子会话上，在这里改不了";
			default: return result.message ?? `${verb}被拒绝（${result.code ?? "未知原因"}）`;
		}
	}
	/**
	* What `/schedules` can DO, as opposed to what the registry remembers.
	*
	* Reads stay in the registry; every write and the delivery history come from
	* the host service, which is the only thing that owns them. Each write
	* refreshes the registry afterwards, so the reply the chat gets and the list
	* it sees next agree.
	*
	* Failures come back as a line instead of a throw: a command always owes the
	* chat an answer, and "the task is gone" is information, not a crash.
	*/
	const scheduleControl = {
		get store() {
			return ctx.get("schedule");
		},
		refresh: refreshScheduleRegistry,
		remove: async (sessionId, id) => {
			const store = ctx.get("schedule");
			if (store?.delete === void 0) return "本部署的定时服务没有提供删除接口";
			try {
				const result = await store.delete({
					sessionId,
					id
				});
				if (result.deleted === false) return scheduleRefusal(result, "删除");
			} catch (error) {
				return error instanceof Error ? error.message : String(error);
			}
			await refreshScheduleRegistry(sessionId).catch(() => {});
		},
		edit: async (sessionId, id, change) => {
			const store = ctx.get("schedule");
			if (store?.update === void 0 || store.list === void 0) return "本部署的定时服务没有提供修改接口";
			let expected;
			try {
				const found = (await store.list({ sessionId })).find((record) => record.id === id);
				if (found === void 0) return "任务已经不在了（可能刚被删除）";
				expected = found;
			} catch (error) {
				return error instanceof Error ? error.message : String(error);
			}
			try {
				const result = await store.update({
					sessionId,
					id,
					expected,
					...change
				});
				if (result.updated !== true) return scheduleRefusal(result, "修改");
			} catch (error) {
				return error instanceof Error ? error.message : String(error);
			}
			await refreshScheduleRegistry(sessionId).catch(() => {});
		}
	};
	/**
	* Call ids whose declared files were already delivered, per session.
	*
	* A turn can end with more than one declaration, and a host may replay
	* the event or nest calls, so the call id is what makes the delivery
	* exactly-once. The set is bounded by the number of declarations one
	* session makes, which is small.
	*/
	const presentedCalls = /* @__PURE__ */ new Map();
	const sessionPresets = /* @__PURE__ */ new Map();
	/**
	* Per-session reasoning effort chosen via /think.
	*
	* Unlike the preset choice above this one survives a restart: it is recorded
	* as a durable `model/selection` event on the session itself, and restored
	* when the agent is composed. The choice belongs to the session — `/sessions`
	* can bring that session back, and it must come back at the effort it was
	* left at.
	*/
	const effortOverrides = new EffortOverrides(ctx);
	const subagentTrackers = /* @__PURE__ */ new Map();
	/** One team card per chat, with the message id it updates in place. */
	const teamTrackers = /* @__PURE__ */ new Map();
	/** 外勤会话镜像 (P141)：未绑定且非子会话的独立会话，按会话节流推一行进度。 */
	const externalMirrorAt = /* @__PURE__ */ new Map();
	/** childId → chatId. 0.1.5 runs every child in its OWN session — the id
	* `subagent/catalog` reports as `childId` IS that session id (verified against
	* this install: each of the 20 catalog ids had a matching session directory),
	* so a child's events arrive under a session that has no chat binding. This map
	* is how they find their panel row without touching the parent's display. */
	const childChat = /* @__PURE__ */ new Map();
	/**
	* 别处的动静该推给哪一个群。
	*
	* 一个会话既不是本群开的、也不是已知子会话时，它和任何一个群都没有关系。
	* 这类消息原先是向**所有**绑定群各发一份的（2026-11-04 现场：`D:\Desktop`
	* 下一个子代理会话让每个群都收到 `T1 进行中`）。代价随群数线性增长，而收
	* 到的读者全都不知道说的是什么。
	*
	* 现在只发给一个群：显式配置的 `externalMirrorChatId`，没配就取第一个绑
	* 定了会话的群（进程内一致——同一轮里多次调用必须落在同一个群，否则同一件
	* 事的进度和交付文件会散到两个群）。一个绑定群都没有时返回 undefined，
	* 调用方据此静默。
	*
	* 2026-11-28：进度镜像不再走这里的「没配就回退」，改为未配置即关闭（见
	* session/event 里的 `mirrorChat`）。本函数的回退现在只服务交付文件播报。
	*/
	const externalMirrorChat = () => {
		const configured = config.externalMirrorChatId;
		if (configured !== "") return configured;
		for (const binding of bySession.values()) return binding.chatId;
	};
	const auditStats = /* @__PURE__ */ new Map();
	const bySession = /* @__PURE__ */ new Map();
	const chatTypes = createChatTypeStore(notify);
	const pendingApprovals = /* @__PURE__ */ new Map();
	/**
	* Arguments of tool calls this turn requested, by call id. An approval names
	* the call it decides but not what that call does, and the human cannot judge
	* an escalation without seeing the command; the log already published these.
	*/
	const pendingCallArguments = /* @__PURE__ */ new Map();
	/** Live workflow run id -> chat id, fed by the durable run-start event. */
	const workflowChats = /* @__PURE__ */ new Map();
	/** Most recent assistant message id per session, for `/feedback`. */
	const lastAssistantIds = /* @__PURE__ */ new Map();
	const pressureWarned = /* @__PURE__ */ new Set();
	/** The last token total seen for a session, so the poll log only speaks when it changed. */
	const lastMeasured = /* @__PURE__ */ new Map();
	const cwd = resolve(config.cwd ?? process.cwd());
	/**
	* Per-chat cwd overrides, loaded once and kept in step with writes.
	*
	* A chat that ran `/ws use <dir>` keeps that directory across restarts and
	* across `/new`: the binding is the chat's, not the session's, because the
	* whole point is that the next conversation starts in the same project.
	*/
	let chatBindingsPromise;
	/**
	* The loaded bindings, for callers that cannot await — the CoT banner runs
	* inside a synchronous renderer callback. Filled on the first read and kept
	* in step by {@link bindChatCwd}; `undefined` only before that first read
	* settles, where the banner simply omits the binding instead of guessing.
	*/
	let chatBindingsCache;
	const chatBindings = () => {
		chatBindingsPromise ??= readChatWorkspaces().then((bindings) => {
			chatBindingsCache = bindings;
			return bindings;
		});
		return chatBindingsPromise;
	};
	/**
	* The directory a chat's next session should start in.
	*
	* Bound chats win; everything else falls back to the deployment `cwd`. The
	* result is canonicalised because the workspace registry validates a session
	* header against a realpath, and an uncanonicalized variant is rejected.
	*
	* @param chatId - the chat asking.
	* @returns the absolute directory for its next session.
	*/
	const chatCwd = async (chatId) => {
		const bound = (await chatBindings())[chatId];
		return bound === void 0 ? cwd : resolve(bound);
	};
	/**
	* Bind one chat to a directory (or clear it with `null`) and drop the cached
	* workspace promise, so the next session resolves the new directory.
	*
	* @param chatId - the chat being rebound.
	* @param dir - absolute directory, or `null` to fall back to the deployment cwd.
	*/
	const bindChatCwd = async (chatId, dir) => {
		await writeChatWorkspace(chatId, dir);
		const bindings = await chatBindings();
		if (dir === null) delete bindings[chatId];
		else bindings[chatId] = dir;
		chatBindingsCache = bindings;
	};
	/**
	* The host's working-directory owner, when this composition loads it.
	*
	* Resolved per call rather than cached: a profile can hot-load the plugin
	* (`dsh` is plugin-based), and a cached `undefined` would keep the bridge in
	* "only the next session moves" mode for the life of the process.
	*
	* `strict = false` because the caller already treats the service as optional
	* and falls back to the session header. With strict lookup a service whose
	* providing fiber is not ACTIVE reads as absent, and the bridge would quietly
	* degrade to "wait for /new" on a fully capable host.
	*/
	const workingDirectory = () => ctx.get("workingDirectory", false);
	/**
	* Where a session actually runs, or undefined when the host cannot say.
	*
	* NOT `session.meta.cwd`: that is the immutable original project. The
	* effective directory is the one every directory-based operation uses, and
	* it moves when `workingDirectory.set` runs. Takes the session because that
	* is what `get` needs — no liveness required to read.
	* @param session - the session to ask about.
	* @returns its current directory, or undefined without the host service.
	*/
	const workingDirectoryOf = (session) => {
		if (session === void 0) return void 0;
		const service = workingDirectory();
		if (service === void 0) return void 0;
		try {
			return service.get(session);
		} catch {
			return;
		}
	};
	/**
	* Move a LIVE agent onto another directory, in place.
	*
	* This is what makes switching a workspace take effect immediately instead of
	* on the next `/new`: the host appends a durable `working-directory/change`
	* event and injects a model-facing notice, and the AGENTS.md loader re-reads
	* the directory on every prompt assembly.
	*
	* A refusal is reported and swallowed: the chat's binding is already written,
	* so the operator still reaches the project on `/new`, and a failed switch
	* must not leave them wondering whether the command ran at all — the caller
	* says which of the two promises held.
	* @param agent - the live agent to move.
	* @param dir - the absolute directory to move it to.
	* @returns the canonical directory it now runs in, or undefined when it could not move.
	*/
	const switchLiveDirectory = async (agent, dir) => {
		const service = workingDirectory();
		if (service === void 0) return void 0;
		try {
			return await service.set(agent, dir);
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			notify(`dsh-lark-bridge: switching session ${agent.session.id} to ${dir} failed: ${detail}`);
			return;
		}
	};
	/**
	* The directory each session id must start in, seeded before the ladder runs.
	*
	* `SessionLadder.create` receives only the session id — the chat it came from
	* is not part of the contract — so the bound directory is handed over here,
	* keyed by the id the acquire path is about to ask for.
	*/
	const pendingSessionCwd = /* @__PURE__ */ new Map();
	/**
	* Multi-agent panel plumbing — ONE updatable card per chat, keyed by the
	* child's own session id.
	*
	* Why `subagent/catalog` and not `subagent/descriptor`: 0.1.5 appends the
	* descriptor inside the CHILD's session (subagent-in-process-driver
	* `attachDescriptorAppend`), so a subscriber on the parent chat session never
	* receives it. The durable parent-side record is `subagent/catalog`
	* (`establishCatalogChild` → `parent.append`), and it carries
	* `childId / childCreatedAt / mode / label`. Wiring the panel to the
	* descriptor is why「多代理执行面板」never appeared while every gate stayed
	* green (2026-09-15).
	*/
	const CARD_UPDATE_MIN_MS = 4e3;
	const streamDebug = process.env.DSH_BRIDGE_STREAM_DEBUG === "1";
	const trackerFor = (chatId) => {
		let tracker = subagentTrackers.get(chatId);
		if (tracker === void 0) {
			tracker = createTracker();
			subagentTrackers.set(chatId, tracker);
		}
		return tracker;
	};
	/** Send the panel the first time, then keep it updated in place. */
	const flushSubagentCard = async (chatId, tracker, force) => {
		const now = Date.now();
		if (!force && tracker.updatedAt !== void 0 && now - tracker.updatedAt < CARD_UPDATE_MIN_MS) return;
		if (tracker.sending === true) {
			tracker.pending = true;
			return;
		}
		tracker.sending = true;
		tracker.updatedAt = now;
		try {
			const card = render(tracker, now);
			if (tracker.messageId === void 0) {
				const sent = await replay.send(chatId, { card });
				tracker.messageId = sent.messageId;
				replay.whenDelivered(sent.messageId, (realId) => {
					const live = subagentTrackers.get(chatId);
					if (live !== void 0 && live.messageId === sent.messageId) live.messageId = realId;
				});
			} else await port.updateCard(tracker.messageId, card);
			tracker.failures = 0;
		} catch (error) {
			tracker.failures = (tracker.failures ?? 0) + 1;
			if (tracker.failures === 3) replay.send(chatId, { markdown: "⚠️ 多代理执行面板更新连续失败，面板上的进展可能已停止刷新；子代理仍在运行，结束时仍会汇报。" }).catch(reportSendFailure);
			reportSendFailure(error);
		} finally {
			tracker.sending = false;
		}
		if (tracker.pending === true) {
			tracker.pending = false;
			await flushSubagentCard(chatId, tracker, true);
		}
	};
	/**
	* 重发面板：把当前那张冻结成快照，再沿消息流底部发一张新的接管更新。
	*
	* 存在的理由只有一个：面板一旦发出去就钉在消息流那个位置，后面的每条消息
	* （子代理完成播报、助手回复、工具结果）都排在它下面，长任务里要往上翻很远
	* 才看得见。飞书没有撤回接口，也没有「把消息重新置底」的接口，所以唯一能让
	* 它回到视野里的办法就是发一张新的。
	*
	* 旧的不能就那么放着：它还顶着「3 在跑」的旧画面，读者分不清哪张是活的，
	* 比没有卡更糟。所以先把它改写成说明白的快照（见 `renderFrozen`），再让它
	* 彻底退出更新循环——`messageId` 换掉之后，所有 flush 都指向新卡。
	* @param chatId - 面板所在的对话。
	* @returns 新卡是否发出；没有可发的面板（一张子代理都没派过）时为 false。
	*/
	const repostSubagentCard = async (chatId) => {
		const tracker = subagentTrackers.get(chatId);
		if (tracker === void 0 || tracker.entries.size === 0) return false;
		if (tracker.sending === true) {
			tracker.pending = true;
			return false;
		}
		const previous = tracker.messageId;
		const now = Date.now();
		if (previous !== void 0) try {
			await port.updateCard(previous, renderFrozen(tracker, now));
			tracker.frozenIds.push(previous);
		} catch (error) {
			reportSendFailure(error);
		}
		delete tracker.messageId;
		delete tracker.updatedAt;
		await flushSubagentCard(chatId, tracker, true);
		return tracker.messageId !== void 0;
	};
	/**
	* Send or refresh the team card for one chat.
	*
	* The card is sent once and updated in place afterwards, so a reader
	* watches one panel instead of scrolling a stream of team notices. The
	* throttle keeps a burst of team events from turning into a burst of card
	* updates.
	* @param chatId - the chat that leads the team.
	* @param force - update even inside the throttle window.
	*/
	const flushTeamCard = async (chatId, force) => {
		const tracker = teamTrackers.get(chatId);
		if (tracker === void 0) return;
		const now = Date.now();
		if (!force && tracker.updatedAt !== void 0 && now - tracker.updatedAt < CARD_UPDATE_MIN_MS) return;
		tracker.updatedAt = now;
		const card = renderTeamCard(tracker.state);
		if (tracker.messageId === void 0) {
			if (tracker.sending === true) {
				tracker.pending = true;
				return;
			}
			tracker.sending = true;
			try {
				const sent = await replay.send(chatId, { card });
				tracker.messageId = sent.messageId;
				replay.whenDelivered(sent.messageId, (realId) => {
					const live = teamTrackers.get(chatId);
					if (live !== void 0 && live.messageId === sent.messageId) live.messageId = realId;
				});
			} finally {
				tracker.sending = false;
			}
			if (tracker.pending === true) {
				tracker.pending = false;
				await flushTeamCard(chatId, true);
			}
			return;
		}
		await port.updateCard(tracker.messageId, card);
	};
	/**
	* Fold a message one teammate relayed into another into the team card.
	*
	* The team package steers a member's message into the recipient's inbox
	* rather than recording a mailbox event, so the card's message list is
	* built from these relayed messages. A chat that has not seen a roster
	* event yet has no card to update, and the message is dropped with a note
	* rather than inventing a team the chat never led.
	*/
	const noteTeamRelayMessage = (chatId, event) => {
		if (!isTeamRelayMessageEvent(event)) return;
		const tracker = teamTrackers.get(chatId);
		if (tracker === void 0) return;
		addTeamRelayMessage(tracker.state, event.data.message, event.data.message.source.senderSessionId);
		flushTeamCard(chatId, true).catch(reportSendFailure);
	};
	const upsertSubagent = (chatId, id, descriptor, force = false) => {
		const tracker = trackerFor(chatId);
		addEntry(tracker, id, descriptor);
		flushSubagentCard(chatId, tracker, force).catch(reportSendFailure);
	};
	/** The panel's「最近在做的事」line: the tool's name plus its most telling string
	* argument (path / command / query). markActivity clips it to one card line. */
	const toolActivityLine = (name, args) => {
		const first = Object.values(args ?? {}).find((v) => typeof v === "string" && v.trim() !== "");
		return first === void 0 ? name : `${name} ${String(first)}`;
	};
	/**
	* Fold one activity sample into a child's row.
	*
	* Attribution here is EXACT rather than guessed: the child works in its own
	* session and callers pass that session id, which is the same id
	* `subagent/catalog` keyed the row with — so concurrent children can never
	* show one child's work under another child's name.
	*/
	const noteChildActivity = (chatId, childId, line, kind = "tool") => {
		const tracker = subagentTrackers.get(chatId);
		if (tracker === void 0 || line.trim() === "") return;
		const entry = markActivity(tracker, childId, line, Date.now(), kind);
		if (entry === void 0) return;
		if (streamDebug) notify(`dsh-lark-bridge: child ${childId}: ${line.slice(0, 60)}`);
		flushSubagentCard(chatId, tracker, entry.chunks <= 1).catch(reportSendFailure);
	};
	/**
	* A child's own session events are what the panel narrates.
	*
	* This routing is the whole point of the panel. Without it the card was
	* rendered once when `subagent/catalog` arrived and then froze at
	* 「进行中 · 0秒」for the child's entire run — the row existed, but the reader
	* still could not see what the child was doing.
	*/
	const noteChildSessionEvent = (chatId, childId, event) => {
		if (isTeamRelayMessageEvent(event)) {
			noteTeamRelayMessage(chatId, event);
			return;
		}
		if (isPresentedEvent(event) && config.presentBridge !== false) {
			const callId = event.data.callId;
			let seen = presentedCalls.get(childId);
			if (seen === void 0) {
				seen = /* @__PURE__ */ new Set();
				presentedCalls.set(childId, seen);
			}
			if (!seen.has(callId)) {
				seen.add(callId);
				(async () => {
					for (const file of event.data.files) {
						const caption = file.description === void 0 || file.description === "" ? `交付文件 · turn ${event.data.turn}` : file.description;
						try {
							await deliverChildDeclaredFile(chatId, file.path, caption);
						} catch (error) {
							const detail = error instanceof Error ? error.message : String(error);
							replay.send(chatId, { markdown: `⚠️ 交付文件 \`${file.path}\` 未能送达：${detail}` }).catch(reportSendFailure);
						}
					}
				})();
			}
			return;
		}
		if (isToolCallEvent(event)) {
			noteChildActivity(chatId, childId, toolActivityLine(event.data.name, event.data.arguments));
			return;
		}
		if (isAssistantMessageEvent(event)) {
			const text = event.data.message.content.filter((block) => block.type === "text" && block.text).map((block) => block.text).join("");
			noteChildActivity(chatId, childId, text.split("\n").map((l) => l.trim()).find((l) => l !== "") ?? "", "message");
		}
	};
	setInterval(() => {
		const now = Date.now();
		for (const [chatId, tracker] of subagentTrackers) {
			if (runningEntries(tracker).length === 0) continue;
			if (tracker.updatedAt !== void 0 && now - tracker.updatedAt < 14e3) continue;
			flushSubagentCard(chatId, tracker, true).catch(reportSendFailure);
		}
	}, 15e3).unref?.();
	/**
	* Proactive context-pressure polling. While a live session is bound, the
	* host `tokenMeter` reports how many tokens the session's context costs; a
	* long task that outgrows the advised ceiling degrades quality before any
	* compaction runs. This heads-up posts at most once per crossing.
	*/
	const pollTokenPressure = () => {
		if (config.tokenPressure.enabled === false) return;
		const tokenMeter = ctx.get("tokenMeter");
		if (tokenMeter === void 0) return;
		const { threshold } = config.tokenPressure;
		for (const [sessionId, binding] of bySession) {
			let total;
			let surface;
			try {
				const measure = tokenMeter.measure(binding.session);
				total = measure.totalTokens;
				surface = measure.surfaceTokens;
			} catch (error) {
				ctx.logger.warn("token pressure measure failed for %s: %s", sessionId, error);
				continue;
			}
			const previous = lastMeasured.get(sessionId);
			if (previous === void 0 || previous !== total) {
				lastMeasured.set(sessionId, total);
				notify(`dsh-lark-bridge: token pressure poll session=${sessionId} total=${total} surface=${surface} threshold=${threshold}`);
			}
			if (total >= threshold) {
				if (pressureWarned.has(sessionId)) continue;
				pressureWarned.add(sessionId);
				replay.send(binding.chatId, { markdown: tokenPressureLine({
					total,
					surface,
					threshold,
					breakdown: readContextBreakdown(ctx, binding.session)
				}) }).catch(reportSendFailure);
			} else pressureWarned.delete(sessionId);
		}
	};
	/**
	* 压缩/修剪完成那一刻的占用与窗口。
	*
	* 事件已经落盘，所以 `measure()` 回放出来的是压完之后的数——正是提示里
	* 「还剩多少可用」要报的那个。测不出来（没有计量服务、会话不可回放）时返回
	* `undefined`，提示退回只说释放量，而不是报一个假数字。
	*/
	const compactionUsage = (session) => {
		const tokenMeter = ctx.get("tokenMeter");
		if (tokenMeter === void 0) return void 0;
		try {
			return {
				total: tokenMeter.measure(session).totalTokens,
				window: readContextWindow(ctx, session)
			};
		} catch (error) {
			ctx.logger.warn("compaction usage measure failed: %s", error);
			return;
		}
	};
	const pressureTimer = config.tokenPressure.enabled === false ? void 0 : setInterval(pollTokenPressure, config.tokenPressure.intervalMs);
	/**
	* Occurrences already surfaced, persisted across restarts.
	*
	* A plain in-memory Set re-announced the whole backlog on every boot, which
	* read as "the bridge keeps telling me about the same missed task". One
	* notice per occurrence is the contract, so it has to outlive the process.
	*/
	const overdueWindowMs = Math.max(1, config.overdueScheduleWindowHours) * 36e5;
	const overdueSeen = readSeen(Date.now(), overdueWindowMs);
	/** The host's schedule table, in the same harness home the store uses. */
	const scheduleTableFile = () => join(process.env.DSH_HOME ?? join(process.env.HOME ?? homedir(), ".dsh"), "storages", "schedule.json");
	/**
	* Surface scheduled tasks whose moment passed without the host delivering them.
	*
	* The host driver does not fire on the clock — it catches up on some later
	* event — so a 09:00 task can land at 15:06 or not at all. This cannot
	* dispatch (that is an agent turn, the host's authority), but it can put the
	* miss in front of the person who scheduled it, with a button to run it now.
	*/
	const checkOverdueSchedules = async () => {
		if (config.notifyOverdueSchedules === false) return;
		let table;
		try {
			table = JSON.parse(await readFile(scheduleTableFile(), "utf8"));
		} catch {
			return;
		}
		const now = Date.now();
		const window = Math.max(1, config.overdueScheduleWindowHours) * 36e5;
		const autoSender = config.autoDispatchOverdueSchedules === true && config.senderAllowlist.length > 0 ? config.senderAllowlist[0] : void 0;
		const tolerance = Math.max(0, config.overdueToleranceMinutes) * 6e4;
		for (const task of overdueTasks(table.tables?.tasks ?? {}, now, window, tolerance)) {
			const key = `${task.id}@${task.scheduledAt}`;
			if (overdueSeen[key] !== void 0) continue;
			const chatId = chatOfSession(task.sessionId);
			if (chatId === void 0) continue;
			markSeen(overdueSeen, key, now);
			if (autoSender !== void 0 && task.sessionId !== void 0) {
				const started = await dispatchOverdue(key, task.sessionId, chatId, autoSender);
				await replay.send(chatId, { markdown: started ? `⏰ 定时任务「${task.title}」漏发了，已经自动补跑（本应 ${localDue(task.scheduledAt)} 执行）。` : `⏰ 定时任务「${task.title}」漏发了，自动补跑没起来，请手动处理。` }).catch(reportSendFailure);
				continue;
			}
			await replay.send(chatId, { card: overdueCard(task, chatId) }).catch(reportSendFailure);
		}
	};
	const overdueTimer = config.notifyOverdueSchedules === false ? void 0 : setInterval(() => {
		checkOverdueSchedules().catch(reportSendFailure);
	}, 6e4);
	const overdueFirstPass = config.notifyOverdueSchedules === false ? void 0 : setTimeout(() => {
		checkOverdueSchedules().catch(reportSendFailure);
	}, 2e4);
	overdueTimer?.unref?.();
	overdueFirstPass?.unref?.();
	chatBindings().catch((error) => {
		notify(`dsh-lark-bridge: reading chat workspace bindings failed: ${String(error)}`);
	});
	/**
	* The workspace chat sessions are accounted under, resolved once. Workspace
	* grouping is an ACCOUNT, not a cwd derivation: a session nobody attaches
	* stays in the GUI's Ungrouped bucket however its cwd reads. Registering the
	* directory when no record exists keeps chat sessions out of that bucket
	* instead of orphaning every one of them.
	*/
	/**
	* Resolve (or register) the workspace record for one directory.
	*
	* Cached by DIRECTORY, not by chat: two chats in the same project share one
	* lookup, and a chat rebound to another project simply asks under a new key —
	* so a rebind can never be served by a stale promise.
	*
	* @param dir - the canonical directory a session starts in.
	* @returns the workspace record, or undefined when no registry is composed.
	*/
	const workspacePromises = /* @__PURE__ */ new Map();
	const chatWorkspace = (dir) => {
		const existing = workspacePromises.get(dir);
		if (existing !== void 0) return existing;
		const pending = (async () => {
			const registry = ctx.get("workspaceRegistry");
			if (registry === void 0) return void 0;
			return await registry.resolveByPath(dir) ?? await registry.create(dir);
		})().catch((error) => {
			notify(`dsh-lark-bridge: workspace lookup failed for ${dir}: ${String(error)}`);
		});
		workspacePromises.set(dir, pending);
		return pending;
	};
	const reportSendFailure = (error) => {
		const detail = error instanceof Error ? error.message : String(error);
		notify(`dsh-lark-bridge: outbound send failed: ${detail}`);
		ctx.logger.warn("outbound send failed: %s", detail);
	};
	/**
	* One platform error as an operator can act on.
	*
	* The SDK's `LarkChannelError` keeps the open-platform `code` and `log_id`
	* away from the message text, and those two are precisely what Feishu's
	* ticket system and its docs ask for — "Invalid ids" without the code is a
	* dead end. Reading them off the error object costs nothing when absent.
	* @param error - whatever was thrown.
	* @returns message plus code/log id when the SDK supplied them.
	*/
	const describeError = (error) => {
		const message = error instanceof Error ? error.message : String(error);
		const record = typeof error === "object" && error !== null ? error : {};
		const code = record.code ?? record.errorCode;
		const logId = record.logId ?? record.log_id;
		const causes = [];
		let cause = record.cause;
		for (let depth = 0; depth < 3 && typeof cause === "object" && cause !== null; depth++) {
			const inner = cause;
			const parts = [inner.code, inner.msg ?? inner.message].filter((part) => part !== void 0 && part !== "").map((part) => String(part));
			if (parts.length > 0 && !causes.includes(parts.join(" "))) causes.push(parts.join(" "));
			cause = inner.cause;
		}
		const extras = [
			code === void 0 ? "" : `code=${String(code)}`,
			logId === void 0 ? "" : `log_id=${String(logId)}`,
			causes.length === 0 ? "" : `飞书返回：${causes.join(" ← ")}`
		].filter((part) => part !== "");
		return extras.length === 0 ? message : `${message}（${extras.join("，")}）`;
	};
	/** Lifecycle emoji feedback on triggering messages; disabled by configuration. */
	const reactions = config.reactionFeedback ? createReactionTracker(port, void 0, reportSendFailure) : void 0;
	/**
	* Live todo progress cards: `todo_write` snapshots render as one card per
	* session, updated in place. This is the chat equivalent of the Web UI's
	* sidebar todo projection.
	*/
	const restoredCards = (kind) => new Map(restoredState.cards.filter((card) => card.kind === kind && card.sessionId !== void 0).map((card) => [card.sessionId, {
		chatId: card.chatId,
		messageId: card.messageId
	}]));
	const rememberCard = (kind, sessionId, chatId, messageId) => {
		restartStore.rememberCard({
			chatId,
			kind,
			messageId,
			...sessionId === void 0 ? {} : { sessionId },
			updatedAt: (/* @__PURE__ */ new Date()).toISOString()
		});
	};
	const todos = createTodoRenderer(port, reportSendFailure, {
		restored: restoredCards("todo"),
		onCard: (sessionId, chatId, messageId) => rememberCard("todo", sessionId, chatId, messageId)
	});
	/** Live goal cards: `goal/change` snapshots render as one card per session. */
	const goals = createGoalRenderer(port, reportSendFailure, {
		restored: restoredCards("goal"),
		onCard: (sessionId, chatId, messageId) => rememberCard("goal", sessionId, chatId, messageId)
	});
	/**
	* The conversations whose goal must be re-armed after a restart.
	*
	* A goal stays durable in the session log across a boot, but its continuation
	* authority resets to `disarmed` and the runtime waits for a human message.
	* That default stops a long task dead on every deploy, so the bridge keeps the
	* short list of conversations to reopen and re-arm by itself.
	*/
	const goalWatch = createGoalWatch();
	/**
	* The model-to-human question flow. dsh's `ask_user_question` tool pauses a
	* tool call until a human answers through the single user-questions provider.
	*
	* The seam allows exactly ONE provider. The web profile's api-proxy
	* registers it first (its questions surface in the browser), so a bridge
	* registered on the web profile would fail the plugin's fiber asynchronously
	* and stop the WebSocket from connecting. Deploy the bridge on a profile
	* WITHOUT the web-app bundle (e.g. bundles = [dsh-base, dsh-lark-bridge]):
	* then this bridge owns the slot and the model's question becomes a Feishu
	* card. On the web profile the register is skipped and chat agents ask in
	* prose instead.
	*/
	const questions = createQuestionProvider(port, (sessionId) => {
		const binding = bySession.get(sessionId);
		return binding === void 0 ? void 0 : { chatId: binding.chatId };
	}, {
		remember: (question) => restartStore.rememberQuestion(question),
		forget: (token) => restartStore.forgetQuestion(token),
		find: (token) => restartStore.load().questions.find((row) => row.token === token),
		answer: (entry, text, operatorId) => {
			replayRestartAnswer(entry, text, operatorId === "" ? config.senderAllowlist[0] ?? "" : operatorId);
		}
	});
	let disposeQuestions;
	try {
		const onQuestion = async (request, next) => {
			try {
				return await questions.provider.ask(request);
			} catch (error) {
				ctx.logger.warn("user-questions answerer failed, delegating: %s", error);
				return await next();
			}
		};
		disposeQuestions = ctx.on("user-questions/request", onQuestion);
	} catch (error) {
		notify(`dsh-lark-bridge: user-questions provider unavailable (${error instanceof Error ? error.message : String(error)})`);
		ctx.logger.warn("user-questions provider unavailable: %s", error);
	}
	/**
	* Resolve the provider/model for a new chat agent.
	*
	* The host's own selection comes first: it carries the choice `/model`
	* saved, and the config values are the deployment's initial defaults
	* rather than a lock. Reading the config first would make `/model` report
	* a switch that never reaches a new agent.
	*/
	const modelSelection = () => {
		const defaults = ctx.get("agentDefaultModel");
		if (defaults !== void 0) return defaults.currentSelection();
		if (config.provider !== void 0 || config.model !== void 0) return {
			provider: config.provider,
			model: config.model
		};
		throw new Error("dsh-lark-bridge: no model configured — set config.provider/model or compose the agentDefaultModel service");
	};
	/**
	* Resolve what one agent joins, and the view its calls are described through.
	* A deployment with a preset roster keeps every model-facing row on the agent
	* plane, so an agent that joins nothing reaches the model with NO tools and
	* none of the deployment's prompt sections. The id is resolved up front to
	* record it, and the join happens inside setup so a broken preset rolls the
	* whole creation back instead of publishing a toolless session.
	* @returns the composition every rung of one session's ladder applies.
	* @throws when the roster supplies no such preset.
	*/
	const composeAgent = async (sessionId) => {
		await ctx.get("loader")?.await();
		const presets = ctx.get("agentPresets");
		const presetId = presets === void 0 ? void 0 : (await presets.resolve(sessionPresets.get(sessionId) ?? config.preset)).id;
		const toolScope = (presets === void 0 || presetId === void 0 ? void 0 : await presets.acquireScope(presetId))?.key;
		return {
			...presetId === void 0 ? {} : { presetId },
			...toolScope === void 0 ? {} : { toolScope },
			presentCall: createCallPresenter(ctx.get("tools"), toolScope),
			setup: async (agentCtx, agent) => {
				if (presets !== void 0 && presetId !== void 0) await presets.mount(agentCtx, presetId);
				composeChatAgent(agentCtx, config, [sendFileTool, ...feishuTools], runtimeDeniedTools, identityClause);
				if (agent !== void 0) {
					effortOverrides.restore(agent.session);
					effortOverrides.install(agentCtx, agent.session.id);
				}
				agentCtx.on("subagent/end", (info) => {
					const binding = bySession.get(sessionId);
					if (binding === void 0) return;
					const tracker = subagentTrackers.get(binding.chatId);
					childChat.delete(info.id);
					const settled = tracker?.entries.get(info.id);
					if (tracker !== void 0) {
						const detail = failureText(info);
						if (settleEntry(tracker, info.id, info.stopReason, Date.now(), detail) !== void 0) flushSubagentCard(binding.chatId, tracker, true).catch(reportSendFailure);
					}
					const delivery = settled === void 0 ? void 0 : deliveryText(settled);
					if (!workflows.isActive(binding.chatId)) replay.send(binding.chatId, { markdown: delivery ?? subagentEndLine(info) }).catch(reportSendFailure);
				});
				const jobs = agentCtx.get("jobs");
				/**
				* The retained output of a settled job, for its completion notice.
				*
				* `readAt` is the non-consuming read: it leaves the cursor the agent
				* pulls from exactly where it is, so announcing a completion never
				* steals output the model still expects to see (a `read()` here would).
				* A notice without its tail still beats no notice, so any failure
				* degrades to "no tail" instead of throwing into the event stream.
				*/
				const jobOutput = (job) => {
					const coords = job.output;
					if (jobs === void 0 || coords === void 0 || coords.total <= coords.earliest) return "";
					try {
						return jobs.readAt(job.id, coords.earliest, sessionId).chunks.map((chunk) => chunk.text).join("");
					} catch (error) {
						console.warn(`[dsh-lark-bridge] 读取子任务 ${job.id} 的输出失败：${error instanceof Error ? error.message : String(error)}`);
						return "";
					}
				};
				jobs?.events?.subscribe({ owners: "scope" }, (event) => {
					if (event.type !== "settled") return;
					if (event.awaited) return;
					const snapshot = event.job;
					if (snapshot.status === "running" || snapshot.status === "stopping") return;
					const binding = bySession.get(sessionId);
					if (binding === void 0) return;
					const output = jobOutput(snapshot);
					const durationMs = Number.isFinite(snapshot.startedAt) && snapshot.startedAt > 0 ? Math.max(0, Date.now() - snapshot.startedAt) : void 0;
					const terminal = {
						id: snapshot.id,
						kind: snapshot.kind,
						label: snapshot.label,
						status: snapshot.status,
						...snapshot.detail === void 0 ? {} : { detail: snapshot.detail },
						...durationMs === void 0 ? {} : { durationMs },
						...output === "" ? {} : { output }
					};
					replay.send(binding.chatId, { markdown: jobDoneLine(terminal, config.limits.jobTailChars) }).catch(reportSendFailure);
				});
			}
		};
	};
	/**
	* One composition per session id, shared by the resume attempt, the create
	* that follows it, and the renderer that describes the session's calls.
	* Resolving a preset re-reads the roster, and a first-contact chat walks every
	* rung, so an uncached ladder would read the roster once per rung.
	*/
	const compositions = /* @__PURE__ */ new Map();
	const compositionFor = (sessionId) => {
		let pending = compositions.get(sessionId);
		if (pending === void 0) {
			pending = composeAgent(sessionId);
			compositions.set(sessionId, pending);
			pending.catch(() => {
				compositions.delete(sessionId);
			});
		}
		return pending;
	};
	const agents = ctx.agents;
	/** Session ids created (not resumed) this boot — they get the first-contact guide. */
	const freshlyCreated = /* @__PURE__ */ new Set();
	const ladder = {
		lookup: (sessionId) => {
			const agent = agents.get(sessionId);
			return agent === void 0 ? void 0 : {
				agent,
				dispose: () => Promise.resolve()
			};
		},
		resume: async (sessionId) => {
			const composition = await compositionFor(sessionId);
			const handle = await agents.resume({
				resumeSessionId: sessionId,
				agentOptions: modelSelection(),
				setup: composition.setup
			});
			publishSlashPanel(handle.agent);
			maybeSyncPendingPanel(handle.agent);
			return handle;
		},
		create: async (sessionId, requested) => {
			const composition = await compositionFor(sessionId);
			const baseSessionId = baseSessionIdOf(sessionId);
			const dir = requested ?? pendingSessionCwd.get(sessionId) ?? pendingSessionCwd.get(baseSessionId) ?? cwd;
			pendingSessionCwd.delete(sessionId);
			pendingSessionCwd.delete(baseSessionId);
			const workspace = await chatWorkspace(dir);
			const handle = await agents.create({
				sessionId,
				meta: {
					cwd: workspace?.path ?? dir,
					...composition.presetId === void 0 ? {} : { agentPreset: composition.presetId }
				},
				agentOptions: modelSelection(),
				setup: composition.setup
			});
			freshlyCreated.add(sessionId);
			if (workspace !== void 0) await workspace.attachSession(sessionId).catch((error) => {
				notify(`dsh-lark-bridge: session ${sessionId} stays ungrouped: ${String(error)}`);
			});
			publishSlashPanel(handle.agent);
			maybeSyncPendingPanel(handle.agent);
			return handle;
		},
		report: (line) => {
			ctx.logger.info(line);
		}
	};
	/**
	* Forget everything this process keyed by a session that stopped serving its
	* conversation.
	*
	* `/new` disposes the previous agent and moves the chat to a fresh id, but
	* the per-session maps below outlived it. The binding was the one that hurt:
	* the ten-minute pressure sweep walks `bySession`, and `tokenMeter.measure`
	* replays a session's own log, which stays readable after disposal — so the
	* retired conversation kept being priced and its total was posted into the
	* chat that had just been rotated, reading as if the brand-new session were
	* already 127k deep (2026-11-06).
	*
	* Only maps that are meaningless once the session is gone are cleared here.
	* `sessionPresets` deliberately survives `/new`: the chat's model choice is
	* the chat's, and dropping it would make every rotation re-pick one.
	*/
	const forgetSession = (sessionId) => {
		bySession.delete(sessionId);
		compositions.delete(sessionId);
		pressureWarned.delete(sessionId);
		lastMeasured.delete(sessionId);
		lastAssistantIds.delete(sessionId);
	};
	const sessions = new ConversationSessions(config.sessionScope, ladder, createRotationStore(), (sessionId) => {
		forgetSession(sessionId);
	});
	ctx.effect(() => {
		const remove = ctx.provide("larkSessionActivation", { 
		/**
		* @param sessionId - 任意绑定到本桥的 session id（可带 :r... 轮换后缀）。
		* @returns 活 agent，或明确错误。
		*/
async activate(sessionId) {
			try {
				const base = baseSessionIdOf(sessionId);
				const key = base.startsWith("feishu-") ? base.slice(7) : base;
				return { agent: (await sessions.ensure(key)).handle.agent };
			} catch (error) {
				return { error: error instanceof Error ? error : new Error(String(error)) };
			}
		} });
		return () => {
			remove();
		};
	}, "dsh-lark-bridge:session-activation");
	/**
	* 每条对话最近一次 `/resume` 列表的会话 id，按展示顺序。
	*
	* 序号是给人用的，必须对应到「他刚才看到的那张列表」——重新 list 一遍会
	* 因为中间有新会话落盘而整体错位，选 3 号却切到别的会话。所以缓存列表本身，
	* 只在 `/resume` 无参时刷新。
	*/
	const resumeLists = /* @__PURE__ */ new Map();
	/** 一张 `/resume` 列表最多列几个会话，多出来的只说数量。 */
	const RESUME_ROWS_MAX = 20;
	/**
	* 其中前几个带「上次做到哪」的预览。
	*
	* 每读一个预览都要扫一遍会话日志，列表整页都读会把一次查看变成磁盘冲击；
	* 而用户要挑的几乎总是最近那几个，更早的看时间和目录就够。
	*/
	const RESUME_PREVIEW_ROWS = 8;
	/**
	* The renderer for one session, opened on first use and kept until the fiber
	* unwinds: it holds the turn's streaming card, which outlives any one message.
	* @param sessionId - the session whose events it renders.
	* @param msg - the message that reached this session.
	* @returns the binding, the same object for every later message of the session.
	* @throws when the session's composition cannot be resolved.
	*/
	const bindingFor = async (sessionId, msg, session) => {
		const existing = bySession.get(sessionId);
		if (existing !== void 0) return existing;
		const { presentCall } = await compositionFor(sessionId);
		compositions.delete(sessionId);
		chatTypes.remember(msg.chatId, msg.chatType);
		const binding = {
			chatId: msg.chatId,
			chatType: msg.chatType,
			renderer: renderFor(msg.chatId, presentCall, session),
			currentMessageId: void 0,
			session
		};
		bySession.set(sessionId, binding);
		try {
			const service = ctx.goals;
			const live = agents.get(sessionId) ?? void 0;
			const view = live === void 0 ? void 0 : service?.get(live);
			if (view?.phase === "active") goalWatch.remember({
				sessionId,
				chatId: msg.chatId,
				chatType: msg.chatType,
				...view.id === void 0 ? {} : { goalId: view.id },
				...view.revision === void 0 ? {} : { revision: view.revision },
				objective: view.objective ?? ""
			});
		} catch {}
		if (config.onboarding && freshlyCreated.delete(sessionId)) replay.send(binding.chatId, onboardingMessage(process.env, identityClause())).catch(reportSendFailure);
		return binding;
	};
	/**
	* The renderer one chat's output goes through.
	*
	* `cot` shows the process as the platform's own agent messages do — reasoning
	* in a thinking area, each tool call with an icon and its result as a code
	* block — and leaves the answer to an ordinary markdown message, which is
	* where the platform says a final answer belongs. `stream` keeps the whole
	* turn in one typewriter card instead, for clients older than that surface.
	* Either way `showProcess` decides whether the process is shown at all.
	* @param chatId - the chat this renderer serves.
	* @param presentCall - the session's tool presenter.
	* @returns the renderer for the configured output.
	*/
	const renderFor = (chatId, presentCall, session) => {
		if (config.output === "stream") return createStreamRenderer(port, chatId, {
			showProcess: config.showProcess,
			presentCall,
			onFailure: reportSendFailure
		});
		return createCotRenderer(port, chatId, {
			showProcess: config.showProcess,
			hidden: config.hideProcessWhenDone,
			presentCall,
			onFailure: reportSendFailure,
			answer: createMessageRenderer(port, chatId, reportSendFailure),
			limits: config.limits,
			banner: () => {
				const bound = [...bySession.values()].find((binding) => binding.chatId === chatId);
				const sessionId = bound?.session.id ?? session?.id;
				const live = session ?? agents.get(sessionId ?? "")?.session ?? bound?.session;
				const wanted = sessionId === void 0 ? void 0 : effortOverrides.get(sessionId);
				const header = live?.requestHeader?.()?.config;
				const configured = ctx.get("agentDefaultModel")?.currentSelection();
				const provider = wanted?.provider ?? header?.provider ?? configured?.provider ?? config.provider;
				const model = wanted?.model ?? header?.model ?? configured?.model ?? config.model;
				const effort = effortName(wanted?.reasoningEffort ?? header?.reasoningEffort ?? configured?.reasoningEffort);
				const runIn = workingDirectoryOf(live) ?? live?.meta?.cwd ?? config.cwd;
				const boundDir = chatBindingsCache?.[chatId];
				return {
					...provider === void 0 || model === void 0 ? {} : { model: `${provider}/${model}` },
					...effort === void 0 ? {} : { effort },
					...runIn === void 0 ? {} : { workspace: runIn },
					...boundDir === void 0 || resolve(boundDir) === runIn ? {} : { boundElsewhere: resolve(boundDir) }
				};
			}
		});
	};
	/**
	* Publish what this chat accepts to the bot's `/` panel. Reconcile is
	* idempotent (create missing, remove stale), so it runs on every session
	* acquire — a restart that resumes sessions still refreshes the panel.
	* Fire and forget: discovery is a convenience, and every command works
	* typed by hand.
	*/
	/**
	* The Loader tree as of now, flattened for the chat inventory: the bridge's
	* scoped context shares the root loader, so its entries ARE the deployment's
	* plugin tree. Structural group rows (no name) are filtered downstream.
	*/
	const loaderEntries = () => {
		try {
			const loader = ctx.get("loader");
			const entries = loader?.entries;
			if (entries === void 0) return void 0;
			return [...entries.call(loader)];
		} catch {
			return;
		}
	};
	/** The channel-owned commands, independent of any agent's scope — the boot-time panel floor. */
	const channelCommands = (locale) => [
		{
			name: CONSOLE_COMMAND,
			description: describeCommand(CONSOLE_COMMAND, locale, "Open the console card")
		},
		{
			name: PRESET_COMMAND,
			description: describeCommand(PRESET_COMMAND, locale, "View or switch mode")
		},
		{
			name: SESSIONS_COMMAND,
			description: describeCommand(SESSIONS_COMMAND, locale, "View session history")
		},
		{
			name: SESSION_COMMAND,
			description: describeCommand(SESSION_COMMAND, locale, "Inspect the current session")
		},
		{
			name: TOOLS_COMMAND,
			description: describeCommand(TOOLS_COMMAND, locale, "View, deny, or allow tools")
		},
		{
			name: SCHEDULES_COMMAND,
			description: describeCommand(SCHEDULES_COMMAND, locale, "View scheduled reminders")
		},
		{
			name: JOBS_COMMAND,
			description: describeCommand(JOBS_COMMAND, locale, "View background jobs")
		},
		{
			name: AUDIT_COMMAND,
			description: describeCommand(AUDIT_COMMAND, locale, "View operation audit")
		},
		{
			name: BALANCE_COMMAND,
			description: describeCommand(BALANCE_COMMAND, locale, "DeepSeek API balance")
		},
		{
			name: MANUAL_COMMAND,
			description: describeCommand(MANUAL_COMMAND, locale, "The full user guide")
		},
		...ctx.get("messageFeedback") === void 0 ? [] : [{
			name: FEEDBACK_COMMAND,
			description: describeCommand(FEEDBACK_COMMAND, locale, "Record feedback about this session")
		}],
		{
			name: CONTEXT_COMMAND,
			description: describeCommand(CONTEXT_COMMAND, locale, "View context pressure")
		},
		{
			name: SKILLS_COMMAND,
			description: describeCommand(SKILLS_COMMAND, locale, "List / inspect discoverable skills")
		},
		{
			name: MODEL_COMMAND,
			description: describeCommand(MODEL_COMMAND, locale, "View or switch the default model")
		},
		{
			name: THINK_COMMAND,
			description: describeCommand(THINK_COMMAND, locale, "View or change this session’s reasoning effort")
		},
		{
			name: "ws",
			description: describeCommand("ws", locale, "List registered workspaces")
		},
		{
			name: PLUGINS_COMMAND,
			description: describeCommand(PLUGINS_COMMAND, locale, "List deployed plugins and status")
		},
		{
			name: CONFIG_COMMAND,
			description: describeCommand(CONFIG_COMMAND, locale, "View current configuration")
		},
		{
			name: "bot",
			description: describeCommand("bot", locale, "Bridge dual-end status, settings, plugin sync")
		},
		...config.restartCommand === "" ? [] : [{
			name: RESTART_COMMAND,
			description: describeCommand(RESTART_COMMAND, locale, "Restart the host process")
		}],
		{
			name: STOP_COMMAND,
			description: describeCommand(STOP_COMMAND, locale, "Stop the current task")
		},
		{
			name: "new",
			description: describeCommand("new", locale, "Start a new session")
		},
		{
			name: RESUME_COMMAND,
			description: describeCommand(RESUME_COMMAND, locale, "Switch to a stored session")
		},
		{
			name: PANEL_COMMAND,
			description: describeCommand(PANEL_COMMAND, locale, "Repost the subagent panel")
		},
		{
			name: HELP_COMMAND,
			description: describeCommand(HELP_COMMAND, locale, "Show available commands")
		}
	];
	/**
	* The panel belongs to the Feishu APP, and a fleet shares one app: when web
	* and desktop both boot, two differently composed host command sets would
	* rewrite the panel out from under each other, and the menu stops matching
	* whichever endpoint actually answers the commands. The arbitration's
	* active endpoint is therefore the single panel writer — standbys keep
	* their list to themselves and re-sync the moment they are promoted
	* (election, `/bot activate`), which the inbound path drives through
	* `maybeSyncPendingPanel`.
	*/
	let panelSyncPending = false;
	const ownPanel = async () => {
		const arbitration = await arbitrationForInbound();
		if (arbitration === null) return true;
		const syncCtx = getSyncContext();
		return isActiveEndpoint(arbitration, (await ensureDeviceId()).deviceId, syncCtx?.form ?? "web", syncCtx?.profile ?? "web");
	};
	const publishSlashPanel = (agent) => {
		if (!config.syncSlashCommands) return;
		(async () => {
			if (!await ownPanel()) {
				panelSyncPending = true;
				notify("dsh-lark-bridge: standby endpoint skipped slash-panel sync (the active endpoint owns the panel)");
				return;
			}
			panelSyncPending = false;
			const hosted = ctx.get("commands")?.list(agent) ?? [];
			const locale = config.locale;
			syncSlashPanel(port, [...hosted.map((descriptor) => ({
				name: descriptor.name,
				description: describeCommand(descriptor.name, locale, descriptor.description)
			})), ...channelCommands(locale)].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0), notify).then(({ added, removed }) => {
				if (added.length > 0) notify(`dsh-lark-bridge: registered /${added.join(", /")} on the bot's slash panel`);
				if (removed.length > 0) notify(`dsh-lark-bridge: removed /${removed.join(", /")} from the bot's slash panel`);
			});
		})();
	};
	/** A promoted standby re-syncs the panel once, on the next inbound message. */
	const maybeSyncPendingPanel = (agent) => {
		if (!panelSyncPending || !config.syncSlashCommands) return;
		ownPanel().then((mine) => {
			if (!mine) return;
			panelSyncPending = false;
			publishSlashPanel(agent);
		});
	};
	/** Aborts in-flight command executions when this bridge unwinds. */
	const commands = new AbortController();
	const lastSearchNoticeAt = /* @__PURE__ */ new Map();
	ctx.effect(() => () => {
		commands.abort();
	}, "dsh-lark-bridge:commands");
	const commandSignal = () => commands.signal;
	/**
	* Report a stage that overruns, naming it.
	*
	* The inbound handler awaits several things with no deadline (device state,
	* the cloud arbitration record, session acquisition). When one never
	* settles the handler parks for good: the message is acknowledged with a
	* reaction and then nothing happens — no reply, no error, no log — and only
	* a restart clears it. Naming the stage that overran turns that from
	* guesswork into a one-line diagnosis.
	*/
	const SLOW_STAGE_MS = 1e4;
	const stage = async (messageId, name, run) => {
		const timer = setInterval(() => notify(`dsh-lark-bridge: inbound ${messageId} still in stage=${name} after ${SLOW_STAGE_MS / 1e3}s`), SLOW_STAGE_MS);
		timer.unref?.();
		try {
			return await run();
		} finally {
			clearInterval(timer);
		}
	};
	const handleMessage = async (msg) => {
		notify(`dsh-lark-bridge: inbound ${msg.messageId} in ${msg.chatId}`);
		setTimeout(() => notify(`dsh-lark-bridge: ref'd watchdog fired for ${msg.messageId} (stage timers are unref'd)`), 15e3);
		const refusal = refuseMessage(authorization, msg);
		if (refusal !== void 0) {
			notify(`dsh-lark-bridge: ignored a message in ${msg.chatId}: ${refusal}`);
			return;
		}
		if (msg.senderIsBot === true) return;
		if (msg.content.trim() === "") return;
		if (msg.messageId.startsWith("om_")) reactions?.ack(msg.messageId);
		if (msg.content.trim() !== "/bot activate") {
			if ((await stage(msg.messageId, "device-state", () => readDeviceState())).retired === true) {
				await port.send(msg.chatId, { markdown: "↪️ 本端已退位（设备已迁移）。如需在本机重新启用，请发 `/bot activate`。" }).catch(reportSendFailure);
				return;
			}
			const arbitration = await stage(msg.messageId, "arbitration", () => arbitrationForInbound());
			if (arbitration !== null) {
				const syncCtx = getSyncContext();
				const myIdentity = await stage(msg.messageId, "device-identity", () => ensureDeviceId());
				const myForm = syncCtx?.form ?? "web";
				const myProfile = syncCtx?.profile ?? "web";
				if (!isActiveEndpoint(arbitration, myIdentity.deviceId, myForm, myProfile)) {
					if (!(syncCtx !== void 0 && await claimIfActiveStale(syncCtx, arbitration))) {
						const where = arbitration.form === void 0 ? "" : `（${arbitration.form}${arbitration.profile === void 0 ? "" : `/${arbitration.profile}`}）`;
						notify(`dsh-lark-bridge: standby backed off a message in ${msg.chatId} (active: ${arbitration.activeName}${where})`);
						if (standbyAnswers(msg.content)) await port.send(msg.chatId, { markdown: `🛰️ 本端是待命端，活跃端是 **${arbitration.activeName}**${where}——命令由活跃端执行。这条只读命令请到活跃端发；想让本端接管，发 \`/bot activate\`。` }).catch(reportSendFailure);
						return;
					}
					notify(`dsh-lark-bridge: elected active endpoint ${myIdentity.deviceId} (${myForm}/${myProfile}; previous went silent)`);
				}
			}
		}
		postChronicle(config.chronicleEndpoint, {
			source: config.chronicleSource,
			text: msg.content,
			chatId: msg.chatId
		}, notify);
		try {
			pendingSessionCwd.set(sessionIdFor(conversationKey(config.sessionScope ?? "chat", msg)), await stage(msg.messageId, "chat-cwd", () => chatCwd(msg.chatId)));
			const opened = await stage(msg.messageId, "session-acquire", () => sessions.acquire(msg));
			const binding = await stage(msg.messageId, "session-bind", () => bindingFor(opened.handle.agent.session.id, msg, opened.handle.agent.session));
			binding.currentMessageId = msg.messageId;
			const preemptive = msg.content.trim().toLowerCase();
			if (preemptive === "/stop") {
				opened.handle.agent.cancel("user-requested");
				notify(`dsh-lark-bridge: preemptive /stop for session ${opened.handle.agent.session.id}`);
				await port.send(msg.chatId, { markdown: "⏹ 已停止当前任务" }).catch(reportSendFailure);
				return;
			}
			const wsUse = /^\/ws\s+use(?:\s+(.+))?$/i.exec(msg.content.trim());
			if (wsUse !== null) {
				const asked = (wsUse[1] ?? "").trim().replace(/^["']|["']$/g, "");
				const liveDir = workingDirectoryOf(opened.handle.agent.session);
				if (asked === "") {
					const bound = await chatCwd(msg.chatId);
					const where = liveDir === void 0 ? "" : `\n本会话实际运行目录：\`${liveDir}\``;
					await port.send(msg.chatId, { markdown: `📁 本会话绑定：\`${bound}\`${where}\n\n\`/ws use <目录>\` 切换（立即生效） · \`/ws use default\` 解除绑定` }).catch(reportSendFailure);
					return;
				}
				if (asked.toLowerCase() === "default") {
					await bindChatCwd(msg.chatId, null);
					const moved = await switchLiveDirectory(opened.handle.agent, cwd);
					await port.send(msg.chatId, { markdown: moved === void 0 ? `📁 已解除绑定，回到部署目录 \`${cwd}\`。\n\n⚠️ 本会话当前目录未变（宿主未组合 workingDirectory），发 \`/new\` 生效。` : `📁 已解除绑定，本会话已切回部署目录 \`${moved}\`。\n\n该目录的 \`AGENTS.md\` 从下一条消息起生效。` }).catch(reportSendFailure);
					return;
				}
				const target = resolve(asked);
				let isDirectory = false;
				try {
					isDirectory = statSync(target).isDirectory();
				} catch {}
				if (!isDirectory) {
					await port.send(msg.chatId, { markdown: `⚠️ 目录不存在或不是目录：\`${target}\`\n\n绑定未改动。` }).catch(reportSendFailure);
					return;
				}
				await bindChatCwd(msg.chatId, target);
				const moved = await switchLiveDirectory(opened.handle.agent, target);
				await port.send(msg.chatId, { markdown: moved === void 0 ? `📁 本会话已绑定到 \`${target}\`。\n\n⚠️ 本会话当前目录未变（宿主未组合 workingDirectory），发 \`/new\` 开新会话后生效。` : `📁 本会话已切到 \`${moved}\`。\n\n该目录的 \`AGENTS.md\` 从下一条消息起生效，后续 \`/new\` 也默认落在这个项目。` }).catch(reportSendFailure);
				return;
			}
			if (preemptive === "/new" || preemptive === "/clear") {
				if (opened.handle.agent.status === "running") {
					await port.send(msg.chatId, { markdown: "⏳ 当前任务还在跑：先 /stop 或等它结束，再 /new 开新会话。" }).catch(reportSendFailure);
					return;
				}
				try {
					const rotated = await sessions.rotate(msg, await stage(msg.messageId, "rotate-cwd", () => chatCwd(msg.chatId)));
					notify(`dsh-lark-bridge: /new rotated ${msg.chatId} to session ${rotated.handle.agent.session.id}`);
					const warn = rotated.persisted ? "" : "\n⚠️ 但轮换记忆写入失败：重启后这条对话会退回旧历史，重要话题先别开。";
					await port.send(msg.chatId, { markdown: "🆕 已开新会话。下一条消息起就是新话题；旧会话保留在历史里（`/sessions` 可查）。" + warn }).catch(reportSendFailure);
				} catch (error) {
					await port.send(msg.chatId, { markdown: `⚠️ 开新会话失败：${error instanceof Error ? error.message : String(error)}` }).catch(reportSendFailure);
				}
				return;
			}
			if (new RegExp(`^\\/panel$`, "i").test(msg.content.trim())) {
				try {
					if (!await repostSubagentCard(msg.chatId)) await port.send(msg.chatId, { markdown: "（这条对话还没派过子代理，没有面板可重发。派出子代理后会自动出现。）" }).catch(reportSendFailure);
				} catch (error) {
					await port.send(msg.chatId, { markdown: `⚠️ 重发面板失败：${error instanceof Error ? error.message : String(error)}` }).catch(reportSendFailure);
				}
				return;
			}
			const resumeAsked = /^\/resume(?:\s+(.+))?$/i.exec(msg.content.trim());
			if (resumeAsked !== null) {
				if (opened.handle.agent.status === "running") {
					await port.send(msg.chatId, { markdown: "⏳ 当前任务还在跑：先 /stop 或等它结束，再 /resume 切会话。" }).catch(reportSendFailure);
					return;
				}
				const persistence = ctx.get("sessionPersistence");
				if (persistence === void 0) {
					await port.send(msg.chatId, { markdown: "⚠️ 本部署没有组合会话存储，`/resume` 不可用。" }).catch(reportSendFailure);
					return;
				}
				const asked = (resumeAsked[1] ?? "").trim();
				const currentId = opened.handle.agent.session.id;
				const home = sessionIdFor(conversationKey(config.sessionScope ?? "chat", msg));
				const belongsHere = (id) => id === home || id.startsWith(`${home}:`);
				if (asked === "") {
					let headers;
					try {
						headers = await persistence.list();
					} catch (error) {
						await port.send(msg.chatId, { markdown: `⚠️ 读取会话列表失败：${error instanceof Error ? error.message : String(error)}` }).catch(reportSendFailure);
						return;
					}
					const owned = headers.filter((header) => belongsHere(header.header.id)).sort((a, b) => b.header.createdAt - a.header.createdAt);
					if (owned.length === 0) {
						await port.send(msg.chatId, { markdown: "**历史会话**\n本聊天还没有已保存的会话。" }).catch(reportSendFailure);
						return;
					}
					const shown = owned.slice(0, RESUME_ROWS_MAX);
					resumeLists.set(msg.chatId, shown.map((header) => header.header.id));
					const previewed = await readPreviews(shown.slice(0, RESUME_PREVIEW_ROWS).map((header) => header.header.id), { maxChars: 80 });
					const rows = shown.map((header, index) => {
						const when = new Date(header.header.createdAt).toLocaleString("zh-CN", { hour12: false });
						const where = header.header.cwd === void 0 ? "" : ` · \`${header.header.cwd}\``;
						const mark = header.header.id === currentId ? " ← 当前" : "";
						const preview = previewed[index];
						const head = `${index + 1}. ${when}${where}${mark}`;
						if (preview === void 0) return head;
						const scale = describeScale(preview);
						const span = describeSpan(preview);
						const scaleLine = scale === "" ? "" : `\n   ${scale}${span === "" ? "" : ` · 历时 ${span}`}`;
						const last = preview.lastUser ?? preview.lastAssistant;
						return last === void 0 ? `${head}${scaleLine}` : `${head}${scaleLine}\n   上次：${last}`;
					});
					const more = owned.length > shown.length ? `\n…还有 ${owned.length - shown.length} 个更早的未列出（只显示最近 ${RESUME_ROWS_MAX} 个）。` : "";
					await port.send(msg.chatId, { markdown: `**历史会话**（${owned.length} 个）\n${rows.join("\n")}${more}\n\n发 \`/resume <序号>\` 切过去。会话本身不会被改动，只是这条对话改为接着它聊。` }).catch(reportSendFailure);
					return;
				}
				let targetId;
				if (/^\d+$/.test(asked)) {
					const list = resumeLists.get(msg.chatId);
					if (list === void 0) {
						await port.send(msg.chatId, { markdown: "⚠️ 序号只对最近一次 `/resume` 列表有效：先发 `/resume` 看列表。" }).catch(reportSendFailure);
						return;
					}
					const index = Number(asked);
					if (index < 1 || index > list.length) {
						await port.send(msg.chatId, { markdown: `⚠️ 序号超出范围（1–${list.length}）：先发 \`/resume\` 看列表。` }).catch(reportSendFailure);
						return;
					}
					targetId = list[index - 1];
				} else targetId = asked;
				if (targetId === currentId) {
					await port.send(msg.chatId, { markdown: "↩️ 已经在这个会话上了，没有切换。" }).catch(reportSendFailure);
					return;
				}
				try {
					const attached = await sessions.attach(msg, targetId);
					notify(`dsh-lark-bridge: /resume moved ${msg.chatId} to session ${attached.handle.agent.session.id}`);
					const warn = attached.persisted ? "" : "\n⚠️ 但切换记忆写入失败：重启后这条对话会退回原来的会话。";
					const [preview] = await readPreviews([attached.handle.agent.session.id], { maxChars: 150 });
					const scale = preview === void 0 ? "" : describeScale(preview);
					const recap = preview === void 0 ? "" : [
						scale === "" ? "" : `\n这段对话有 ${scale}。`,
						preview.lastUser === void 0 ? "" : `\n上次你说：「${preview.lastUser}」`,
						preview.lastAssistant === void 0 ? "" : `\n我上次回：「${preview.lastAssistant}」`
					].join("");
					await port.send(msg.chatId, { markdown: `🔁 已切到会话 \`${attached.handle.agent.session.id}\`。${recap}\n下一条消息起就接着那个会话聊。${warn}` }).catch(reportSendFailure);
				} catch (error) {
					await port.send(msg.chatId, { markdown: `⚠️ 切换会话失败：${error instanceof Error ? error.message : String(error)}` }).catch(reportSendFailure);
				}
				return;
			}
			if (isCommandLine(msg.content)) {
				const sessionId = opened.handle.agent.session.id;
				const presetBefore = sessionPresets.get(sessionId);
				const deniedBefore = [...runtimeDeniedTools].join("\0");
				let outcome;
				try {
					if (/^\/(?:console|控制台)\s*$/iu.test(msg.content.trim())) {
						await openConsole(msg.chatId, opened.handle.agent.session.id);
						return;
					}
					await stage(msg.messageId, "schedule-seed", () => seedScheduleRegistry(opened.handle.agent.session));
					outcome = await stage(msg.messageId, "command", async () => runCommandLine(msg.content, opened.handle.agent, ctx.get("commands"), commandSignal(), ctx.get("agentPresets"), ctx.get("sessionPersistence"), msg.chatId, runtimeDeniedTools, scheduleRegistry, auditStats, config, sessionPresets, ctx.get("sessionQuery"), ctx.get("jobs"), ctx.get("messageFeedback"), lastAssistantIds.get(sessionId), ctx.get("tokenMeter"), ctx.get("skills"), ctx.get("agentDefaultModel"), {
						...config.provider === void 0 ? {} : { provider: config.provider },
						...config.model === void 0 ? {} : { model: config.model }
					}, ctx.get("workspaceRegistry"), await chatCwd(msg.chatId), loaderEntries(), getSyncContext(), ctx.get("tools"), (await compositionFor(sessionId)).toolScope, (await chatBindings())[msg.chatId] !== void 0, {
						llm: ctx.get("llm"),
						efforts: effortOverrides,
						ctx,
						sessionCwd: await chatCwd(msg.chatId),
						sessionCwdBound: (await chatBindings())[msg.chatId] !== void 0,
						sessionPreset: sessionPresets.get(sessionId),
						schedule: scheduleControl
					}));
				} catch (error) {
					const detail = error instanceof Error ? error.message : String(error);
					notify(`dsh-lark-bridge: command execution failed for chat ${msg.chatId}: ${detail}`);
					ctx.logger.warn("command execution failed for chat %s: %s", msg.chatId, error);
					try {
						const stack = error instanceof Error ? error.stack ?? error.message : String(error);
						appendFileSync("/tmp/dsh-session-crash.log", `[${(/* @__PURE__ */ new Date()).toISOString()}] chat=${msg.chatId} command=${msg.content}\n${stack}\n\n`);
					} catch {}
					await port.send(msg.chatId, { text: `⚠️ 命令执行失败：${detail}` }).catch(reportSendFailure);
					return;
				}
				if (sessionPresets.get(sessionId) !== presetBefore) compositions.delete(sessionId);
				if ([...runtimeDeniedTools].join("\0") !== deniedBefore) restartStore.rememberDeniedTools([...runtimeDeniedTools]);
				if (outcome.reply !== "") await replay.send(binding.chatId, { markdown: outcome.reply }).catch(reportSendFailure);
				if (outcome.card !== void 0) await replay.send(binding.chatId, { card: outcome.card }).catch(reportSendFailure);
				return;
			}
			const busyPlan = busyDelivery(opened.handle.agent.status === "running", config.busyPolicy, opened.handle.agent);
			if (busyPlan.receipt !== "") replay.send(binding.chatId, { markdown: busyPlan.receipt }).catch(reportSendFailure);
			if (msg.messageId.startsWith("om_")) binding.renderer.aim({
				messageId: msg.messageId,
				...msg.threadId === void 0 ? {} : { threadId: msg.threadId }
			});
			let fileNotes = [];
			if (config.autoSaveFiles && msg.resources?.length) try {
				fileNotes = (await saveInboundFiles(msg, (mid, fk, type) => port.downloadResourceWithMeta(mid, fk, type), config.cwd ?? process.cwd())).notes;
			} catch {}
			if (config.autoResumeGoals) {
				const agent = opened.handle.agent;
				try {
					const view = ctx.goals?.get(agent);
					if (view !== void 0 && view?.phase === "active" && view.activation === "disarmed") {
						const ref = {
							id: view.id,
							revision: view.revision
						};
						await ctx.goals?.resume(agent, ref);
						notify(`dsh-lark-bridge: auto-resumed goal "${ref.id}" for session ${agent.session.id}`);
					}
				} catch (error) {
					notify(`dsh-lark-bridge: auto-resume skipped for session ${opened.handle.agent.session.id}: ${String(error)}`);
					ctx.logger.warn("goal auto-resume skipped: %s", error);
				}
			}
			{
				const prefix = await stage(msg.messageId, "briefing", async () => briefingPrefix(config.briefingFile, opened.handle.agent.session.id, notify));
				const quote = await stage(msg.messageId, "quote", async () => {
					const parentId = msg.replyToMessageId;
					if (parentId === void 0 || parentId === "" || parentId === msg.messageId) return void 0;
					if (msg.threadId !== void 0 && parentId === msg.threadId) return void 0;
					const fetchOne = port.fetchMessage;
					if (typeof fetchOne !== "function") return void 0;
					try {
						const quotedMsg = await fetchOne.call(port, parentId);
						return {
							prefix: quotedPrefix(await withCardText(quotedMsg, parentId, typeof port.fetchRawMessage === "function" ? port.fetchRawMessage.bind(port) : void 0), config.limits.quoteChars, config.showMessageTime),
							message: quotedMsg
						};
					} catch (error) {
						notify(`dsh-lark-bridge: quoted message ${parentId} unreadable: ${error instanceof Error ? error.message : String(error)}`);
						return;
					}
				});
				const quoted = quote?.prefix ?? "";
				const imageSource = quote?.message?.resources?.some((resource) => resource.type === "image") === true && quote?.message !== void 0 ? quote.message.messageId : msg.messageId;
				const images = await collectImages(msg, port, ctx.get("attachments"), config.attachImages, (line) => notify(`dsh-lark-bridge: ${line}`), imageSource);
				const allNotes = [...fileNotes];
				const sentAt = config.showMessageTime ? messageTimeStamp(msg.createTime) : void 0;
				const gap = config.showMessageTime ? sessionGapPhrase(opened.handle.agent.session.id, Date.now()) : "";
				const spoken = [
					quoted,
					sentAt === void 0 ? msg.content : `${gap === "" ? `[${sentAt}]` : `[${sentAt} · 距上一轮 ${gap}]`}\n${msg.content}`,
					...allNotes
				].filter((part) => part !== "").join("\n");
				const turn = chatUserMessage({
					...msg,
					content: spoken
				}, images);
				let content = prefix === "" ? turn.content : Object.freeze([{
					type: "text",
					text: prefix
				}, ...turn.content]);
				const parkedInject = busyPlan.policy === "inject" && opened.handle.agent.status !== "running";
				if (parkedInject) notify(`dsh-lark-bridge: inject downgraded to followup for session ${opened.handle.agent.session.id} (turn closed before delivery)`);
				const delivery = parkedInject ? "queue" : busyPlan.policy;
				const message = {
					...turn,
					content
				};
				if (delivery === "steer") opened.handle.agent.steer?.(message);
				else if (delivery === "inject") opened.handle.agent.inject?.(message);
				else opened.handle.agent.followup(message);
			}
		} catch (error) {
			notify(`dsh-lark-bridge: agent creation failed for chat ${msg.chatId}: ${String(error)}`);
			ctx.logger.warn("agent creation failed for chat %s: %s", msg.chatId, error);
			const stack = error instanceof Error ? error.stack ?? error.message : String(error);
			try {
				appendFileSync("/tmp/dsh-session-crash.log", `[${(/* @__PURE__ */ new Date()).toISOString()}] chat=${msg.chatId}\n${stack}\n\n`);
			} catch {}
			await port.send(msg.chatId, { text: `⚠️ 无法启动会话：${error instanceof Error ? error.message : String(error)}` }).catch(reportSendFailure);
		}
	};
	const settleApproval = (id, outcome, decidedBy) => {
		const pending = pendingApprovals.get(id);
		if (pending === void 0) return false;
		pendingApprovals.delete(id);
		pending.clearReminder?.();
		pending.settle(outcome);
		port.updateCard(pending.messageId, settledCard(pending.toolName, outcome, decidedBy)).catch(reportSendFailure);
		return true;
	};
	const askViaCard = async (binding, request, next) => {
		const id = randomUUID();
		let sent;
		try {
			const command = request.callId === void 0 ? void 0 : pendingCallArguments.get(request.callId);
			sent = await rawPort.send(binding.chatId, { card: approvalCard(request.toolName, request.reason, command === void 0 ? void 0 : boundCardText(command, config.limits.approvalArgChars), id) });
		} catch (error) {
			reportSendFailure(error);
			return next();
		}
		return new Promise((resolveOutcome) => {
			let reminder;
			if (config.approvalReminderMs > 0) reminder = setTimeout(() => {
				if (!pendingApprovals.has(id)) return;
				port.send(binding.chatId, { markdown: `⏳ 有一张审批卡等你处理（\`${request.toolName}\`）——点卡片上的按钮继续，或发 \`/stop\` 取消当前操作。` }).catch(reportSendFailure);
			}, config.approvalReminderMs);
			restartStore.rememberApproval({
				id,
				chatId: binding.chatId,
				sessionId: binding.session.id,
				...sent.messageId === void 0 ? {} : { messageId: sent.messageId },
				title: request.toolName,
				askedAt: (/* @__PURE__ */ new Date()).toISOString()
			});
			pendingApprovals.set(id, {
				chatId: binding.chatId,
				chatType: binding.chatType,
				messageId: sent.messageId,
				toolName: request.toolName,
				...reminder === void 0 ? {} : { clearReminder: () => clearTimeout(reminder) },
				settle: resolveOutcome
			});
			request.signal?.addEventListener("abort", () => {
				settleApproval(id, "cancelled");
			}, { once: true });
		});
	};
	/**
	* Drive a goal card's buttons: pause / resume / clear. The buttons carry the
	* session id, so a click from elsewhere is refused before touching the goal.
	*/
	const handleGoalCardAction = (evt, value) => {
		const binding = bySession.get(value.sessionId);
		if (binding === void 0 || binding.chatId !== evt.chatId) return { toast: {
			type: "info",
			content: "该目标卡已失效"
		} };
		const clickRefusal = refuseApprovalClick(authorization, {
			operatorId: evt.operator.openId,
			chatId: evt.chatId
		}, {
			chatId: binding.chatId,
			chatType: binding.chatType
		});
		if (clickRefusal !== void 0) {
			notify(`dsh-lark-bridge: rejected a goal click: ${clickRefusal}`);
			return { toast: {
				type: "error",
				content: "你无权操作此目标"
			} };
		}
		const agent = agents.get(value.sessionId);
		if (agent === void 0) return { toast: {
			type: "info",
			content: "该会话当前不在线"
		} };
		const goals = ctx.goals;
		if (goals === void 0) return { toast: {
			type: "error",
			content: "目标服务不可用"
		} };
		const view = goals.get(agent);
		if (view === void 0) return { toast: {
			type: "info",
			content: "当前没有目标"
		} };
		const ref = {
			id: view.id,
			revision: view.revision
		};
		try {
			const labels = {
				pause: "已暂停",
				resume: "已继续",
				clear: "已清除"
			};
			if (value.operation === "pause") goals.pause(agent, ref);
			else if (value.operation === "resume") goals.resume(agent, ref);
			else goals.clear(agent, ref);
			notify(`dsh-lark-bridge: goal ${value.operation} for session ${value.sessionId}`);
			return { toast: {
				type: "success",
				content: labels[value.operation]
			} };
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			notify(`dsh-lark-bridge: goal ${value.operation} failed for session ${value.sessionId}: ${detail}`);
			return { toast: {
				type: "error",
				content: `操作失败：${detail}`
			} };
		}
	};
	/**
	* The account-switcher card's buttons: fleet-single-writer (both ends
	* receive every click; only the arbitration-active endpoint acts), then
	* operator authorization, then the same switch/forget the text command
	* runs. The result lands as a toast plus a chat line — the stale card
	* stays behind, the line is the truth.
	*/
	const handleAccountCardAction = async (evt, acct) => {
		const syncCtx = getSyncContext();
		if (syncCtx === void 0) return { toast: {
			type: "error",
			content: "同步层未就绪，稍后再试"
		} };
		const arbitration = await arbitrationForInbound();
		if (arbitration !== null) {
			if (!isActiveEndpoint(arbitration, (await ensureDeviceId()).deviceId, syncCtx.form, syncCtx.profile)) return { toast: {
				type: "info",
				content: "本端为待命端，已忽略（活跃端处理中）"
			} };
		}
		const refusal = refuseMessage(authorization, {
			senderId: evt.operator.openId,
			chatId: evt.chatId,
			chatType: "p2p"
		});
		if (refusal !== void 0) {
			notify(`dsh-lark-bridge: rejected an account-card click: ${refusal}`);
			return { toast: {
				type: "error",
				content: "你无权切换账号"
			} };
		}
		const outcome = acct.act === "use" ? await accountUseByName(syncCtx, acct.name) : await accountForgetByName(syncCtx, acct.name);
		replay.send(evt.chatId, { markdown: outcome.text }).catch(reportSendFailure);
		return { toast: {
			type: outcome.ok ? "success" : "error",
			content: outcome.ok ? acct.act === "use" ? `已切换到 ${acct.name}，重启后生效` : `已删除 ${acct.name}` : "没有这个账号，见聊天里的提示"
		} };
	};
	/**
	* Run one missed occurrence, on a human's button or on the watchdog's own
	* decision.
	*
	* The dispatch itself is the host's authority, so this goes the long way
	* round: it rebuilds the inbound message the schedule driver would have sent
	* and feeds it through the ordinary inbound path. That path carries the
	* authorization, device-state and arbitration checks — which is the point.
	* Faking a dispatch would skip them, and a task firing on a retired device is
	* exactly the duplicate the arbitration exists to prevent.
	*
	* The sender is who asked for the run: the clicking human, or the first
	* allowlisted sender when the watchdog decided on its own. Either way the run
	* is attributable and passes the allowlist on its own merits.
	* @param key - occurrence key: task id plus the scheduled instant.
	* @param sessionId - the session the task is bound to.
	* @param chatId - where the outcome is reported.
	* @param senderId - open id the turn is attributed to.
	* @returns whether a turn was actually started.
	*/
	/**
	* 把「重启后才提交的答案/审批」当成一条新消息送回同一个会话。
	*
	* 走普通入站路径：授权、设备退位、云端仲裁一个都不跳过——绕过它们伪造一次
	* 执行，才是真正会出重复的写法。
	* @param entry - 落盘的待回答条目（聊天与会话）。
	* @param text - 用户这次给出的答复，已经是人话。
	* @param senderId - 点按钮的人，作为这条消息的发起人。
	*/
	async function replayRestartAnswer(entry, text, senderId) {
		const msg = {
			messageId: `restored-${Date.now()}`,
			chatId: chatOfSession(entry.sessionId) ?? entry.chatId,
			chatType: "p2p",
			senderId,
			senderType: "user",
			senderIsBot: false,
			content: text,
			rawContentType: "text",
			resources: [],
			mentions: [],
			mentionAll: false,
			mentionedBot: true,
			createTime: Date.now()
		};
		try {
			await handleMessage(msg);
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			notify(`dsh-lark-bridge: replaying a restored answer failed: ${detail}`);
			ctx.logger.warn("restored answer replay failed: %s", detail);
		}
	}
	async function dispatchOverdue(key, sessionId, chatId, senderId) {
		const taskId = key.split("@")[0];
		let prompt;
		try {
			prompt = JSON.parse(await readFile(scheduleTableFile(), "utf8")).tables?.tasks?.[taskId ?? ""]?.record?.prompt;
		} catch {}
		if (prompt === void 0 || prompt.trim() === "") {
			await replay.send(chatId, { markdown: "⚠️ 这条定时任务的定义已经读不到了，没法补跑。" }).catch(reportSendFailure);
			return false;
		}
		const msg = {
			messageId: `overdue-${Date.now()}`,
			chatId: chatOfSession(sessionId) ?? chatId,
			chatType: "p2p",
			senderId,
			senderType: "user",
			senderIsBot: false,
			content: prompt,
			rawContentType: "text",
			resources: [],
			mentions: [],
			mentionAll: false,
			mentionedBot: true,
			createTime: Date.now()
		};
		try {
			await handleMessage(msg);
			return true;
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			notify(`dsh-lark-bridge: overdue schedule run failed for ${taskId}: ${detail}`);
			ctx.logger.warn("overdue schedule run failed: %s", detail);
			return false;
		}
	}
	/**
	* One managed card entity per chat, with strictly increasing sequences.
	* Kept in `panel.ts` so the create-vs-update decision is unit-testable.
	*/
	const consoleCards = createConsoleCardStore();
	/**
	* The message each chat's console card currently lives in.
	*
	* A replacement is only invisible when the previous message is taken down
	* with it, so this map decides what to recall after the new card is sent.
	*/
	const consoleMessages = /* @__PURE__ */ new Map();
	for (const card of restoredState.cards) if (card.kind === "console") consoleMessages.set(card.chatId, card.messageId);
	/**
	* Put the console in front of a chat.
	*
	* **Always a new message.** The card is a managed CardKit 2.0 entity, so
	* `createCard` + `send({cardId})` is the only sequence that is guaranteed to
	* appear: `updateCardById` re-renders that entity in place and emits no new
	* message, which from the chat side is indistinguishable from a bridge that
	* ignored the command. That is exactly how `/console` looked dead — the log
	* shows `console card updated in place (seq 5/6/7)` for three consecutive
	* commands while the operator's screen never changed.
	*
	* The previous console message is recalled after the new one lands, so the
	* chat keeps one live card instead of a column of them. Recall is
	* best-effort: a refusal must never turn a command that worked into an error.
	* @param chatId - the chat it belongs to.
	* @param sessionId - the session its controls act on.
	*/
	async function openConsole(chatId, sessionId) {
		const card = panelCard(await consoleView(sessionId, chatId));
		let cardId;
		try {
			cardId = (await replay.createCard(card)).cardId;
		} catch (first) {
			notify(`dsh-lark-bridge: cardkit create failed for ${chatId}, retrying once: ${describeError(first)}`);
			await new Promise((resolve) => {
				setTimeout(resolve, 600);
			});
			try {
				cardId = (await replay.createCard(card)).cardId;
			} catch (error) {
				await reportConsoleFailure(chatId, sessionId, `cardkit.v1.card.create 失败：${describeError(error)}`);
				return;
			}
		}
		notify(`dsh-lark-bridge: console card entity created for ${chatId} (${cardId})`);
		const previous = consoleMessages.get(chatId);
		try {
			const sent = await replay.send(chatId, { cardId });
			consoleCards.created(chatId, cardId);
			const messageId = sent.messageId;
			if (messageId !== void 0 && messageId !== "" && !isUndeliveredId(messageId)) consoleMessages.set(chatId, messageId);
			else {
				consoleMessages.delete(chatId);
				if (messageId !== void 0 && isUndeliveredId(messageId)) replay.whenDelivered(messageId, (realId) => {
					consoleMessages.set(chatId, realId);
				});
			}
			notify(`dsh-lark-bridge: console card sent for ${chatId} (${messageId ?? "no id"})`);
		} catch (error) {
			await reportConsoleFailure(chatId, sessionId, `im.v1.messages 发送失败：${describeError(error)}`);
			return;
		}
		const recall = port.recallMessage;
		if (previous !== void 0 && !isUndeliveredId(previous) && previous !== consoleMessages.get(chatId) && recall !== void 0) try {
			await recall.call(port, previous);
			notify(`dsh-lark-bridge: recalled previous console message ${previous}`);
		} catch (error) {
			notify(`dsh-lark-bridge: could not recall previous console message ${previous}: ${describeError(error)}`);
		}
	}
	/**
	* Tell the chat a console card failed, in a way that survives whatever broke.
	*
	* **Plain text only.** The failed step may well be cardkit itself, and a
	* `schema: "2.0"` card pushed through `im.v1.messages` is downgraded to its
	* fallback text by the platform (the mistake AGENTS.md records) — so a
	* "diagnostic card" here would be the one thing guaranteed not to render.
	* The text carries the same four facts and always goes out.
	* @param chatId - the chat that asked.
	* @param sessionId - the session whose state was being rendered.
	* @param detail - what failed, with the platform's message.
	*/
	async function reportConsoleFailure(chatId, sessionId, detail) {
		notify(`dsh-lark-bridge: console failed for ${chatId}: ${detail}`);
		ctx.logger.warn("console failed for chat %s: %s", chatId, detail);
		await port.send(chatId, { text: `⚠️ 控制台打不开：${detail}\n\n会话 \`${sessionId}\`\n再发一次 \`/console\` 可重试。` }).catch(reportSendFailure);
	}
	/**
	* Read the state one console rendering needs.
	*
	* Every field is read fresh rather than cached, because the whole point of
	* pressing a control is to see the world after the change.
	* @param sessionId - the session the card acts on.
	* @param chatId - the chat, whose `/ws use` binding decides the working dir.
	* @returns the view to render.
	*/
	const consoleView = async (sessionId, chatId) => {
		const selection = ctx.get("agentDefaultModel")?.currentSelection();
		const liveSession = agents.get(sessionId)?.session;
		const override = liveSession === void 0 ? void 0 : effortOverrides.get(liveSession.id);
		const currentModel = override?.provider !== void 0 && override.model !== void 0 ? `${override.provider}/${override.model}` : selection === void 0 ? "未配置" : `${selection.provider}/${selection.model}`;
		const models = await discoverModels(ctx.get("llm"));
		const workspaces = (ctx.get("workspaceRegistry")?.list?.() ?? []).map((entry) => entry.path);
		const session = agents.get(sessionId)?.session;
		const breakdown = session === void 0 ? void 0 : readContextBreakdown(ctx, session);
		const used = breakdown === void 0 ? void 0 : breakdown.messageTokens + breakdown.systemTokens + breakdown.toolsTokens;
		const window = session === void 0 ? void 0 : readContextWindow(ctx, session);
		return {
			sessionId,
			currentModel,
			models,
			currentWorkspace: workingDirectoryOf(session) ?? session?.meta?.cwd ?? await chatCwd(chatId),
			boundWorkspace: await chatCwd(chatId),
			canSwitchLive: workingDirectory() !== void 0,
			workspaces,
			...used === void 0 ? {} : { contextUsed: used },
			...window === void 0 ? {} : { contextWindow: window }
		};
	};
	/**
	* The session one chat currently talks to, or undefined when it has none.
	*
	* This is the session the console card describes, and the id its redraw has
	* to be bounded to: an unrouted redraw (empty id) renders a card about no
	* session at all.
	* @param chatId - the chat to look up.
	* @returns the session id, or undefined.
	*/
	const chatSessionId = (chatId) => [...bySession.values()].find((binding) => binding.chatId === chatId)?.session.id;
	/**
	* Redraw this chat's console after an interaction.
	*
	* The front half of {@link handlePanelAction} was broken out so the workspace
	* branch can end in the SAME redraw every other branch gets. It used to
	* `return` a toast from inside that branch instead, so a workspace pick wrote
	* the binding and then left the card untouched — the operator's description
	* was exact: "改完工作区，卡片不会自动更新，要手动点一下刷新". The toast said
	* the click landed, the card said nothing happened, and the two disagreed.
	*
	* Failures are reported, never thrown: the caller has already answered the
	* click, and a redraw problem must not turn into. A chat with no session at
	* all gets an explicit line rather than a card about nothing.
	* @param chatId - the chat whose card is being redrawn.
	*/
	async function redrawConsole(chatId) {
		const sessionId = chatSessionId(chatId);
		if (sessionId === void 0) {
			notify(`dsh-lark-bridge: console redraw skipped for ${chatId}: no session`);
			await port.send(chatId, { text: "这个聊天还没有会话，先发一条消息或 `/new`，再 `/console`。" }).catch(reportSendFailure);
			return;
		}
		try {
			await openConsole(chatId, sessionId);
		} catch (error) {
			notify(`dsh-lark-bridge: console redraw failed: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
	/**
	* Apply one console interaction, then redraw the card.
	*
	* The redraw is unconditional: a switch that succeeded and one that silently
	* did nothing must not look identical, and the only way to tell them apart is
	* to show the state the bridge now believes.
	* @param evt - the card action.
	* @param action - what the control asked for.
	* @returns the toast to show the clicker.
	*/
	const handlePanelAction = async (evt, action) => {
		const defaults = ctx.get("agentDefaultModel");
		notify(`dsh-lark-bridge: panel ${action.section}/${action.op} option=${evt.action.option ?? "∅"} formValue=${JSON.stringify(evt.action.formValue ?? null)} picked=${panelSubmitted(evt.action) ?? "∅"}`);
		const effect = resolvePanelAction(action, action.value ?? panelSubmitted(evt.action));
		if (effect.kind === "invalid") return { toast: {
			type: "warning",
			content: effect.reason
		} };
		if (effect.kind === "new-session") {
			try {
				await handleMessage({
					messageId: `panel-new-${Date.now()}`,
					chatId: evt.chatId,
					chatType: "p2p",
					senderId: evt.operator.openId,
					senderType: "user",
					senderIsBot: false,
					content: "/new",
					rawContentType: "text",
					resources: [],
					mentions: [],
					mentionAll: false,
					mentionedBot: true,
					createTime: Date.now()
				});
			} catch (error) {
				return { toast: {
					type: "error",
					content: `新建失败：${error instanceof Error ? error.message : String(error)}`
				} };
			}
			const fresh = chatSessionId(evt.chatId);
			if (fresh !== void 0) await openConsole(evt.chatId, fresh).catch(reportSendFailure);
			return { toast: {
				type: "success",
				content: "已新建会话"
			} };
		}
		const sessionId = chatSessionId(evt.chatId) ?? "";
		if (effect.kind === "set-model") {
			const liveSession = agents.get(sessionId)?.session;
			if (liveSession !== void 0) {
				effortOverrides.set(liveSession, {
					provider: effect.provider,
					model: effect.model
				});
				notify(`dsh-lark-bridge: model -> ${effect.provider}/${effect.model} for ${liveSession.id}`);
			}
			if (defaults?.saveSelection !== void 0) try {
				await defaults.saveSelection({
					...defaults.currentSelection(),
					provider: effect.provider,
					model: effect.model
				});
				notify(`dsh-lark-bridge: model default saved as ${effect.provider}/${effect.model}`);
			} catch (error) {
				notify(`dsh-lark-bridge: model default not saved (session already switched): ${error instanceof Error ? error.message : String(error)}`);
			}
		} else if (effect.kind === "set-workspace") {
			const target = resolve(effect.path);
			let isDirectory = false;
			try {
				isDirectory = statSync(target).isDirectory();
			} catch {}
			if (!isDirectory) return { toast: {
				type: "error",
				content: `目录不存在或不是目录：${target}`
			} };
			try {
				await bindChatCwd(evt.chatId, target);
			} catch (error) {
				return { toast: {
					type: "error",
					content: `写入工作区绑定失败：${error instanceof Error ? error.message : String(error)}`
				} };
			}
			const liveAgent = agents.get(chatSessionId(evt.chatId) ?? "");
			const moved = liveAgent === void 0 ? void 0 : await switchLiveDirectory(liveAgent, target);
			notify(`dsh-lark-bridge: workspace for ${evt.chatId} -> ${target} (live switch ${moved === void 0 ? "deferred to /new" : "applied"})`);
		}
		await redrawConsole(evt.chatId);
		return { toast: {
			type: "success",
			content: effect.kind === "set-workspace" ? workingDirectory() === void 0 ? "已绑定，发 /new 生效" : "已切换，本会话立即生效" : "已更新"
		} };
	};
	const handleCardAction = (evt) => {
		const questionResponse = questions.handleCardAction(evt);
		if (questionResponse !== void 0) return questionResponse;
		const overdue = overdueActionValue(evt.action.value);
		if (overdue !== void 0) {
			dispatchOverdue(overdue.key, overdue.sessionId, evt.chatId, evt.operator.openId);
			return { toast: {
				type: "info",
				content: "正在执行…"
			} };
		}
		const panelAction = panelActionValue(evt.action.value) ?? panelSubmitAction(evt.action.name);
		if (panelAction !== void 0) {
			handlePanelAction(evt, panelAction);
			return { toast: {
				type: "info",
				content: "正在应用…"
			} };
		}
		const acct = accountCardValue(evt.action.value);
		if (acct !== void 0) {
			handleAccountCardAction(evt, acct);
			return { toast: {
				type: "info",
				content: "正在处理…"
			} };
		}
		const goalValue = goalActionValue(evt.action.value);
		if (goalValue !== void 0) return handleGoalCardAction(evt, goalValue);
		const value = approvalActionValue(evt.action.value);
		if (value === void 0) return void 0;
		const pending = pendingApprovals.get(value.id);
		if (pending === void 0) return { toast: {
			type: "info",
			content: "该审批已失效"
		} };
		const clickRefusal = refuseApprovalClick(authorization, {
			operatorId: evt.operator.openId,
			chatId: evt.chatId
		}, pending);
		if (clickRefusal !== void 0) {
			notify(`dsh-lark-bridge: rejected an approval click: ${clickRefusal}`);
			return { toast: {
				type: "error",
				content: "你无权批准此操作"
			} };
		}
		const outcome = value.decision === "allow" ? "allowed-once" : "rejected";
		const decidedBy = evt.operator.name ?? evt.operator.openId;
		if (!settleApproval(value.id, outcome, decidedBy)) return { toast: {
			type: "info",
			content: "该审批已失效"
		} };
		return { toast: {
			type: value.decision === "allow" ? "success" : "info",
			content: value.decision === "allow" ? "已允许执行一次" : "已拒绝"
		} };
	};
	ctx.effect(() => replay.on("message", (msg) => {
		handleMessage(msg).catch((error) => {
			const detail = error instanceof Error ? error.message : String(error);
			notify(`dsh-lark-bridge: inbound handler failed for ${msg.messageId}: ${detail}`);
			ctx.logger.warn("inbound handler failed for %s: %s", msg.messageId, error);
			reactions?.fail(msg.messageId);
		});
	}), "dsh-lark-bridge:on(message)");
	ctx.effect(() => replay.on("cardAction", handleCardAction), "dsh-lark-bridge:on(cardAction)");
	ctx.effect(() => replay.on("reject", (evt) => {
		if (evt.reason === "no_mention") {
			ctx.logger.debug("rejected %s in %s: %s", evt.messageId, evt.chatId, evt.reason);
			return;
		}
		ctx.logger.info("rejected %s in %s from %s: %s", evt.messageId, evt.chatId, evt.senderId, evt.reason);
		if (evt.reason === "bot_loop") notify(`dsh-lark-bridge: bot loop guard tripped in chat ${evt.chatId} — traffic from bots is being refused`);
	}), "dsh-lark-bridge:on(reject)");
	ctx.effect(() => replay.on("error", (error) => {
		notify(`dsh-lark-bridge: transport error [${error.code}]: ${error.message}`);
		ctx.logger.warn("transport error [%s]: %s", error.code, error.message);
	}), "dsh-lark-bridge:on(error)");
	let disconnectedAt;
	ctx.effect(() => replay.on("reconnecting", () => {
		replay.setConnected(false);
		disconnectedAt ??= Date.now();
		notify("dsh-lark-bridge: connection lost, reconnecting — outbound is queued and will replay once restored");
		ctx.logger.warn("connection lost, reconnecting");
	}), "dsh-lark-bridge:on(reconnecting)");
	/**
	* 重连后核实断线窗口里是否真有用户消息丢失，再决定说不说。
	*
	* 传输层没有游标，断线期间的事件在到达桥之前就没了；但消息本身还在飞书
	* 服务器上。原来一断线就发一条"可能丢了消息"的提示，对已经自己察觉到
	* 断线的用户就是噪音（2026-11-04 运营方质疑）。现在先按窗口拉一次历史，
	* 只有真的存在 user 消息才点名告诉对方丢了 N 条；窗口里没有消息就静默。
	* 拉不到（无凭证/无权限/网络）才退回通用提示，保证不漏报。
	*/
	const reportGap = async (chats, gapStartMs, gapEndMs, gapMs) => {
		const gapLabel = gapMs < 12e4 ? `${Math.round(gapMs / 1e3)} 秒` : `${Math.round(gapMs / 6e4)} 分钟`;
		const fallback = `⚠️ 连接中断了约 ${gapLabel}——期间发来的消息飞书不会补送，若有遗漏请重发。`;
		const send = (chatId, markdown) => {
			replay.send(chatId, { markdown }).catch(reportSendFailure);
		};
		const credentials = config.appId !== void 0 && config.appSecret !== void 0 ? {
			appId: config.appId,
			appSecret: config.appSecret,
			...config.domain !== void 0 ? { domain: config.domain } : {}
		} : void 0;
		if (credentials === void 0) {
			for (const chatId of chats) send(chatId, fallback);
			return;
		}
		const cloud = new FeishuCloud(credentials, deps.fetchImpl);
		const counts = await Promise.allSettled(chats.map(async (chatId) => {
			return (await cloud.listMessages(chatId, gapStartMs, gapEndMs)).filter((message) => message.senderType === "user").length;
		}));
		for (let index = 0; index < chats.length; index += 1) {
			const chatId = chats[index];
			const result = counts[index];
			if (result.status === "rejected") {
				ctx.logger.warn("gap history read failed for %s: %s", chatId, result.reason instanceof Error ? result.reason.message : String(result.reason));
				send(chatId, fallback);
				continue;
			}
			if (result.value === 0) {
				ctx.logger.debug("gap of %s lost no user message in %s", gapLabel, chatId);
				continue;
			}
			send(chatId, `⚠️ 刚才连接断了约 ${gapLabel}，这期间你有 ${result.value} 条消息没送到，请重发。`);
		}
	};
	ctx.effect(() => replay.on("reconnected", () => {
		replay.setConnected(true);
		notify("dsh-lark-bridge: connection restored");
		ctx.logger.info("connection restored");
		const gapStart = disconnectedAt;
		disconnectedAt = void 0;
		if (gapStart === void 0) return;
		if (config.gapNoticeMinMs <= 0) return;
		const gapEnd = Date.now();
		const gapMs = gapEnd - gapStart;
		if (gapMs < config.gapNoticeMinMs) return;
		const chats = [...new Set([...bySession.values()].map((binding) => binding.chatId))];
		if (chats.length === 0) return;
		reportGap(chats, gapStart, gapEnd, gapMs).catch(reportSendFailure);
	}), "dsh-lark-bridge:on(reconnected)");
	if (config.syncSlashCommands) {
		const floor = channelCommands(config.locale);
		(async () => {
			for (let attempt = 1; attempt <= 3; attempt += 1) try {
				const { added } = await syncSlashPanel(port, floor, notify);
				if (added.length > 0) notify(`dsh-lark-bridge: registered /${added.join(", /")} on the bot's slash panel`);
				return;
			} catch {
				if (attempt === 3) return;
				await new Promise((resolve) => setTimeout(resolve, attempt * 15e3));
			}
		})();
	}
	ctx.on("workflow/phase", (info, title) => {
		workflows.phase(info.id, title);
	});
	ctx.on("workflow/log", (info, message) => {
		const chatId = workflowChats.get(info.id);
		if (chatId === void 0) return;
		replay.send(chatId, { markdown: workflowLogLine(message) }).catch(reportSendFailure);
	});
	/**
	* Host contract mirror: 0.1.5 delivers live assistant streaming through the
	* Agent-scoped `agent/assistant-stream` event. Older harnesses appended an
	* `assistant/chunk` session event instead, and 0.1.5 dropped that producer —
	* the type survives only in the session-format migrations, so a renderer
	* that waits for it renders no reasoning at all while the run looks healthy.
	*
	* The frame union carries `turn`/`step` on `start` and only the `chunk` on
	* each `chunk` frame, so the pair is tracked per attempt and folded back in
	* before handing the renderer the event shape it already consumes.
	*/
	const attemptSteps = /* @__PURE__ */ new Map();
	ctx.on("agent/assistant-stream", ({ agent, frame }) => {
		const sessionId = agent.session.id;
		const binding = bySession.get(sessionId);
		if (binding === void 0) return;
		const owner = agents.get(sessionId);
		if (owner !== void 0 && owner !== agent) return;
		if (frame.type === "end") {
			attemptSteps.delete(frame.attemptId);
			return;
		}
		if (frame.type === "start") {
			attemptSteps.set(frame.attemptId, {
				turn: frame.turn,
				step: frame.step
			});
			return;
		}
		const at = attemptSteps.get(frame.attemptId) ?? {
			turn: 0,
			step: 0
		};
		binding.renderer.handle({
			type: "assistant/chunk",
			data: {
				turn: at.turn,
				step: at.step,
				chunk: frame.chunk
			}
		});
	});
	ctx.on("session/event", (session, event) => {
		const binding = bySession.get(session.id);
		if (binding === void 0) {
			const childOf = childChat.get(session.id);
			if (childOf !== void 0) {
				noteChildSessionEvent(childOf, session.id, event);
				return;
			}
			if (isScheduleDrivenMessage(event)) {
				const chatId = chatOfSessionId(session.id, config.sessionScope ?? "chat");
				if (chatId !== void 0 && !bySession.has(session.id)) (async () => {
					const chatType = await chatTypes.lookup(chatId) ?? "p2p";
					if (bySession.has(session.id)) return;
					const pseudo = {
						chatId,
						chatType
					};
					await bindingFor(session.id, pseudo, session);
					notify(`dsh-lark-bridge: re-bound ${session.id} to ${chatId} for a scheduled reminder`);
				})().catch(reportSendFailure);
				return;
			}
			if (isPresentedEvent(event) && config.presentBridge !== false) {
				const callId = event.data.callId;
				let seen = presentedCalls.get(session.id);
				if (seen === void 0) {
					seen = /* @__PURE__ */ new Set();
					presentedCalls.set(session.id, seen);
				}
				if (!seen.has(callId)) {
					seen.add(callId);
					const watcher = externalMirrorChat();
					if (watcher === void 0) return;
					for (const file of event.data.files) {
						const caption = file.description === void 0 || file.description === "" ? `交付文件 · turn ${event.data.turn}` : file.description;
						replay.send(watcher, { markdown: `📎 另一个会话声明了交付文件：\`${file.path}\`${caption === "" ? "" : ` · ${caption}`}\n（该会话不是本群开的，文件没送到本群；路径可以直接打开）` }).catch(() => {});
					}
				}
				return;
			}
			const mirrorChat = config.externalMirrorChatId === "" ? void 0 : externalMirrorChat();
			const notable = isStepStartEvent(event) || isTurnEndEvent(event);
			const nowMs = Date.now();
			const last = externalMirrorAt.get(session.id);
			if (mirrorChat !== void 0 && notable && (last === void 0 || nowMs - last >= 6e4)) {
				externalMirrorAt.set(session.id, nowMs);
				const turn = event.data.turn;
				const label = isTurnEndEvent(event) ? `第 ${turn ?? "?"} 轮完成` : `第 ${turn ?? "?"} 轮开始`;
				replay.send(mirrorChat, { markdown: `⚙️ 另一个会话在跑（不是本群开的）：${label}` }).catch(() => {});
			}
			return;
		}
		if (isStepStartEvent(event) && event.data.step === 1) restartStore.startTurn({
			chatId: binding.chatId,
			sessionId: session.id,
			turn: event.data.turn,
			startedAt: (/* @__PURE__ */ new Date()).toISOString()
		});
		if (isTurnEndEvent(event)) restartStore.endTurn(binding.chatId);
		if (isTurnEndEvent(event)) {
			const panel = subagentTrackers.get(binding.chatId);
			if (panel !== void 0 && settleRunningOneShots(panel) > 0) flushSubagentCard(binding.chatId, panel, true).catch(reportSendFailure);
		}
		{
			let stats = auditStats.get(session.id);
			if (stats === void 0) {
				stats = {
					startedAt: Date.now(),
					turns: 0,
					steps: 0,
					toolCalls: 0,
					turnErrors: 0,
					compactions: 0,
					retries: 0,
					subagents: 0,
					workflows: 0,
					schedules: 0
				};
				auditStats.set(session.id, stats);
			}
			if (isToolCallEvent(event)) stats.toolCalls += 1;
			else if (isTurnEndEvent(event)) {
				stats.turns += 1;
				if (event.data.reason.kind === "error") stats.turnErrors += 1;
			} else if (isStepStartEvent(event)) stats.steps += 1;
			else if (isCompactionStartEvent(event)) stats.compactions += 1;
			else if (isLlmRetryEvent(event)) stats.retries += 1;
			else if (isSubagentDescriptorEvent(event)) stats.subagents += 1;
			else if (isWorkflowRunStartEvent(event)) stats.workflows += 1;
			else if (isScheduleChangeEvent(event)) stats.schedules += 1;
		}
		if (isAssistantMessageEvent(event)) lastAssistantIds.set(session.id, event.data.message.id);
		if (isToolCallEvent(event)) {
			pendingCallArguments.set(event.data.callId, event.data.arguments);
			if (event.data.name === "workflow") workflows.opening(binding.chatId, workflowNameFromArguments(event.data.arguments));
		} else if (isTurnEndEvent(event)) pendingCallArguments.clear();
		if (isToolResultEvent(event) && event.data.error !== void 0) workflows.abandon(binding.chatId);
		if (reactions !== void 0 && binding.currentMessageId !== void 0) {
			if (isStepStartEvent(event)) reactions.working(binding.currentMessageId);
			else if (isTurnEndEvent(event)) {
				if (event.data.reason.kind === "error") reactions.fail(binding.currentMessageId);
				else reactions.done(binding.currentMessageId);
				binding.currentMessageId = void 0;
			}
		}
		if (isTodoWriteEvent(event)) {
			const items = event.data.todos.filter((item) => item.status === "pending" || item.status === "in_progress" || item.status === "completed");
			todos.handle(session.id, binding.chatId, items);
		}
		if (isGoalChangeEvent(event)) {
			const goal = event.data.goal;
			if (goal !== void 0 && (goal.phase === "active" || goal.phase === "paused" || goal.phase === "blocked" || goal.phase === "complete")) goals.handle(session.id, binding.chatId, {
				operation: event.data.operation,
				goal: {
					objective: goal.objective,
					phase: goal.phase,
					...goal.blockedReason !== void 0 ? { blockedReason: goal.blockedReason } : {},
					...goal.maxGoalRounds !== void 0 ? { maxGoalRounds: goal.maxGoalRounds } : {}
				}
			});
			if (goal !== void 0 && goal.phase === "active") goalWatch.remember({
				sessionId: session.id,
				chatId: binding.chatId,
				chatType: binding.chatType,
				...goal.id === void 0 ? {} : { goalId: goal.id },
				...goal.revision === void 0 ? {} : { revision: goal.revision },
				objective: goal.objective
			});
			else goalWatch.forget(session.id);
		}
		if (isWorkflowRunStartEvent(event)) {
			workflowChats.set(event.data.runId, binding.chatId);
			workflows.runStart(event.data, binding.chatId);
		} else if (isWorkflowAgentStartEvent(event)) workflows.agentStart(event.data);
		else if (isWorkflowAgentEndEvent(event)) workflows.agentEnd(event.data);
		else if (isWorkflowRunEndEvent(event)) {
			workflowChats.delete(event.data.runId);
			workflows.runEnd(event.data);
		}
		if (isCompactionStartEvent(event)) replay.send(binding.chatId, { markdown: "📦 上下文较长，正在压缩（较早内容将被摘要）…" }).catch(reportSendFailure);
		else if (isCompactionSummaryEvent(event)) replay.send(binding.chatId, { markdown: compactionSummaryLine(event.data, classifyShadowed(session, event.data.shadowedSeqs), compactionUsage(session)) }).catch(reportSendFailure);
		else if (isCompactionPruneEvent(event)) replay.send(binding.chatId, { markdown: compactionPruneLine(event.data, classifyShadowed(session, event.data.shadowedSeqs), compactionUsage(session)) }).catch(reportSendFailure);
		else if (isCompactionEndEvent(event)) {
			if (event.data.error !== void 0) replay.send(binding.chatId, { markdown: `⚠️ 上下文压缩失败：${event.data.error}` }).catch(reportSendFailure);
		}
		if (isSubagentDescriptorEvent(event)) {
			const tracker = subagentTrackers.get(binding.chatId);
			if (tracker !== void 0) flushSubagentCard(binding.chatId, tracker, true).catch(reportSendFailure);
		}
		if (isSubagentCatalogEvent(event)) {
			childChat.set(event.data.childId, binding.chatId);
			if (config.announceSubagents !== false && !workflows.isActive(binding.chatId)) {
				const label = event.data.label === void 0 || event.data.label.trim() === "" ? "未命名任务" : event.data.label.trim();
				replay.send(binding.chatId, { markdown: `🔀 派出子代理 · ${label}\n（进展会实时更新，完成后一并汇报）` }).catch(reportSendFailure);
			}
			upsertSubagent(binding.chatId, event.data.childId, {
				mode: event.data.mode,
				...event.data.label === void 0 ? {} : { label: event.data.label }
			}, true);
		}
		if (isTeamRelayMessageEvent(event)) noteTeamRelayMessage(binding.chatId, event);
		if (isTeamMemberEvent(event) || isTeamTaskEvent(event) || isTeamMessageEvent(event) || isTeamMessageDeliveredEvent(event)) {
			const teamId = event.data.teamId;
			let tracker = teamTrackers.get(binding.chatId);
			if (tracker === void 0 || tracker.state.teamId !== teamId) {
				tracker = { state: createTeamState(teamId) };
				teamTrackers.set(binding.chatId, tracker);
			}
			if (isTeamMemberEvent(event)) addTeamMember(tracker.state, event.data.member);
			else if (isTeamTaskEvent(event)) addTeamTask(tracker.state, event.data.task);
			else if (isTeamMessageEvent(event)) addTeamMessage(tracker.state, event.data.message);
			else markTeamMessageDelivered(tracker.state, event.data.messageId);
			flushTeamCard(binding.chatId, true).catch(reportSendFailure);
		}
		if (isPresentedEvent(event)) {
			if (config.presentBridge !== false) {
				const callId = event.data.callId;
				let seen = presentedCalls.get(session.id);
				if (seen === void 0) {
					seen = /* @__PURE__ */ new Set();
					presentedCalls.set(session.id, seen);
				}
				if (!seen.has(callId)) {
					seen.add(callId);
					(async () => {
						for (const file of event.data.files) {
							const caption = file.description === void 0 || file.description === "" ? `交付文件 · turn ${event.data.turn}` : file.description;
							try {
								await deliverDeclaredFile(session.id, file.path, caption);
							} catch (error) {
								const detail = error instanceof Error ? error.message : String(error);
								replay.send(binding.chatId, { markdown: `⚠️ 交付文件 \`${file.path}\` 未能送达：${detail}` }).catch(reportSendFailure);
							}
						}
					})();
				}
			}
		}
		if (isScheduleChangeEvent(event)) {
			const sessionId = session.id;
			const byId = scheduleRegistry.get(sessionId) ?? /* @__PURE__ */ new Map();
			const id = event.data.schedule?.id ?? event.data.id;
			const known = id === void 0 ? void 0 : byId.get(id);
			applyScheduleChange(byId, event.data);
			if (byId.size === 0) scheduleRegistry.delete(sessionId);
			else scheduleRegistry.set(sessionId, byId);
			const view = {
				...known === void 0 ? {} : {
					title: known.title,
					time: known.time,
					timeZone: known.timeZone,
					weekdays: known.weekdays,
					expression: known.expression,
					scheduledAt: known.scheduledAt
				},
				...event.data.schedule === void 0 ? {} : {
					kind: event.data.schedule.kind,
					prompt: event.data.schedule.prompt,
					...event.data.schedule.title === void 0 ? {} : { title: event.data.schedule.title },
					...event.data.schedule.everySeconds === void 0 ? {} : { everySeconds: event.data.schedule.everySeconds }
				},
				...known === void 0 || event.data.schedule?.kind !== void 0 ? {} : { kind: known.kind },
				...known === void 0 || event.data.schedule?.prompt !== void 0 ? {} : { prompt: known.prompt }
			};
			if (event.data.operation === "dispatch") {
				if (config.notifyOnScheduleDispatch) replay.send(binding.chatId, { markdown: scheduleDispatchLine(view) }).catch(reportSendFailure);
			} else {
				const line = scheduleLine({
					operation: event.data.operation,
					...view
				});
				if (line !== void 0) replay.send(binding.chatId, { markdown: line }).catch(reportSendFailure);
			}
		}
		if (isWebSearchRequestEvent(event)) {
			const nowMs = Date.now();
			const last = lastSearchNoticeAt.get(binding.chatId);
			if (last === void 0 || nowMs - last >= 9e4) {
				lastSearchNoticeAt.set(binding.chatId, nowMs);
				replay.send(binding.chatId, { markdown: webSearchLine() }).catch(reportSendFailure);
			}
		}
		if (isLlmRetryEvent(event)) {
			const line = retryLine(event.data);
			if (line !== void 0) replay.send(binding.chatId, { markdown: line }).catch(reportSendFailure);
		}
		binding.renderer.handle(event);
	});
	ctx.on("approval/request", (request, next) => {
		const binding = bySession.get(request.agent.session.id);
		if (binding === void 0) return next();
		return askViaCard(binding, request, next);
	}, { prepend: true });
	/**
	* Re-open the conversations we recorded as having an active goal, and re-arm
	* each of them.
	*
	* A goal's phase survives a restart, but its continuation authority does not:
	* the runtime leaves it `disarmed` until a human message arrives. For a
	* background job that message never comes, so the task sits stopped with
	* nobody watching — which is exactly what a deploy must not do to it.
	*
	* Two things have to happen for a re-armed goal to be useful, and both are
	* done here: the session has to be reopened (an agent is what holds the goal),
	* and the chat binding has to be rebuilt (a renderer is what its output goes
	* through). Re-arming without either would leave a goal running with nowhere
	* to report.
	*/
	const resumeWatchedGoals = async () => {
		const watched = goalWatch.pending();
		if (watched.length === 0) return;
		notify(`dsh-lark-bridge: re-arming ${watched.length} active goal(s) after boot`);
		const service = ctx.goals;
		for (const entry of watched) try {
			const handle = await ladder.resume(entry.sessionId);
			const pseudo = {
				chatId: entry.chatId,
				chatType: entry.chatType
			};
			await bindingFor(entry.sessionId, pseudo, handle.agent.session);
			const view = service?.get(handle.agent);
			if (view?.phase === "active" && view.activation === "disarmed") {
				await service?.resume(handle.agent, {
					id: view.id,
					revision: view.revision
				});
				notify(`dsh-lark-bridge: re-armed goal ${view.id} for ${entry.chatId}`);
				goalWatch.remember({
					sessionId: entry.sessionId,
					chatId: entry.chatId,
					chatType: entry.chatType,
					goalId: view.id,
					revision: view.revision,
					objective: entry.objective
				});
			} else goalWatch.forget(entry.sessionId);
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			notify(`dsh-lark-bridge: goal re-arm failed for ${entry.sessionId}: ${detail}`);
			ctx.logger.warn("goal re-arm failed for %s: %s", entry.sessionId, detail);
		}
	};
	if (config.resumeGoalsOnBoot && config.autoResumeGoals) {
		const delay = Math.max(0, config.resumeGoalsBootDelaySeconds) * 1e3;
		setTimeout(() => {
			resumeWatchedGoals().catch(reportSendFailure);
		}, delay).unref?.();
	}
	if (restoredState.turns.length > 0) {
		const delay = Math.max(0, config.resumeGoalsBootDelaySeconds) * 1e3;
		setTimeout(() => {
			for (const card of restoredState.cards) {
				if (card.kind !== "stream") continue;
				replay.send(card.chatId, { markdown: "⚠️ 上面那张正文卡写到一半就断了（进程重启），后面的内容不会再有——完整过程见会话记录。" }).catch(reportSendFailure).finally(() => restartStore.forgetCard(card.chatId, "stream"));
			}
			const stoppedChats = new Set(restoredState.cards.filter((card) => card.kind === "team" || card.kind === "subagent" || card.kind === "workflow").map((card) => card.chatId));
			for (const chatId of stoppedChats) replay.send(chatId, { markdown: "ℹ️ 上面那张进度卡停在重启那一刻（那次运行已经结束），后续进度会出现在新卡里。" }).catch(reportSendFailure).finally(() => {
				for (const kind of [
					"team",
					"subagent",
					"workflow"
				]) restartStore.forgetCard(chatId, kind);
			});
			for (const turn of restoredState.turns) replay.send(turn.chatId, { markdown: `⚠️ 上一轮（第 ${turn.turn} 轮）在重启时被中断了，那一轮之后的输出不会再有。\n需要接着做，回一句「继续」就行；不需要就当它已经结束。` }).catch(reportSendFailure).finally(() => restartStore.endTurn(turn.chatId));
		}, delay).unref?.();
	}
	ctx.effect(() => () => {
		if (pressureTimer !== void 0) clearInterval(pressureTimer);
		for (const [id, pending] of [...pendingApprovals]) {
			pendingApprovals.delete(id);
			pending.settle("cancelled");
		}
		disposeQuestions?.();
		const bindings = [...bySession.values()];
		bySession.clear();
		compositions.clear();
		pendingCallArguments.clear();
		lastAssistantIds.clear();
		goals.dispose();
		todos.dispose();
		workflows.dispose();
		for (const binding of bindings) if (binding.currentMessageId !== void 0) reactions?.forget(binding.currentMessageId);
		return Promise.allSettled([sessions.close(), ...bindings.map((binding) => binding.renderer.close())]).then(() => void 0);
	}, "dsh-lark-bridge:agents");
	ctx.effect(() => {
		replay.connect().catch((error) => {
			notify(`dsh-lark-bridge: connect failed: ${error instanceof Error ? error.message : String(error)}`);
			ctx.logger.error("dsh-lark-bridge channel connect failed: %s", error);
		});
		return () => replay.disconnect().catch(reportSendFailure).then(() => {
			replay.dispose();
		});
	}, "dsh-lark-bridge:connect");
}
//#endregion
//#region lib/types/onboarding.js
/**
* First-boot credential acquisition through the official Lark QR device-code
* flow (`registerApp`): a scannable code is shown on the console, the scanning
* user confirms app creation in Feishu (event subscription is configured by
* that flow), and the resulting credentials are handed back for persistence and
* connection.
*
* A code expires after a window the platform states when it issues one. Nobody
* scanning inside that window is the ordinary case — an operator installs the
* plugin, the process starts, and they get to it later — so an expired code is
* re-issued rather than reported as a failure. Every other rejection stops: a
* refused authorization or a rejected request needs a human decision, and a new
* code would not supply one.
* @module dsh-lark-bridge/onboarding
*/
/**
* What the app-creation page is pre-filled with.
*
* Everything here rides on the QR URL, so it carries as little as possible: no
* `addons`, because the platform's own base template already grants the bot
* capability and the message scopes and event subscription this channel needs —
* additive increments only lengthened the URL. No `createOnly` either, so
* selecting an existing app stays available; that page shows the config diff
* and asks the user to re-authorize explicitly.
*/
const REGISTRATION_PRESET = {
	source: "dsh-lark-bridge",
	appPreset: {
		name: "DSH Agent",
		desc: "DSH 会话机器人"
	}
};
/** The rejection code the flow reports when nobody scanned before the code expired. */
const EXPIRED_CODE = "expired_token";
/**
* Shortest gap between two issued codes.
*
* A code that ran its course already took its full validity window, so this
* never delays a real re-issue. It bounds the one case that would otherwise
* spin: a platform that reports a code expired the moment it is issued.
*/
const REISSUE_FLOOR_MS = 6e4;
/**
* Read the flow's own rejection code.
* @param error - the rejection value, of any shape.
* @returns the code, or undefined for a rejection that carries none.
*/
function rejectionCode(error) {
	if (typeof error !== "object" || error === null || !("code" in error)) return void 0;
	const { code } = error;
	return typeof code === "string" ? code : void 0;
}
/**
* Render one rejection as an operator-readable reason.
* @param error - the rejection value, which is usually neither an `Error` nor a string.
* @returns the message, the `code: description` pair, or the stringified value.
*/
function rejectionDetail(error) {
	if (error instanceof Error) return error.message;
	const code = rejectionCode(error);
	if (code === void 0) return String(error);
	const { description } = error;
	return typeof description === "string" ? `${code}: ${description}` : code;
}
/**
* Draw one URL as a QR code for the console.
*
* Rendered unconditionally rather than only for an interactive terminal: a
* deployment whose console is a log file is exactly the one whose operator
* cannot browse the URL on the host, and block characters survive being read
* back out of that file.
* @param url - the registration URL to encode.
* @returns the drawn code, or undefined when it could not be drawn.
*/
async function drawQrCode(url) {
	return new Promise((resolve) => {
		try {
			qrcode.generate(url, { small: true }, (drawn) => {
				resolve(drawn);
			});
		} catch {
			resolve(void 0);
		}
	});
}
/** Sleep, resolving early when the flow unwinds. */
async function delay(ms, signal) {
	if (ms <= 0 || signal.aborted) return;
	return new Promise((resolve) => {
		const timer = setTimeout(() => {
			signal.removeEventListener("abort", onAbort);
			resolve();
		}, ms);
		function onAbort() {
			clearTimeout(timer);
			resolve();
		}
		signal.addEventListener("abort", onAbort, { once: true });
	});
}
/**
* Start the QR onboarding flow as a fiber-owned effect. The pending scan is
* withdrawn on disposal; a completed scan persists first, then hands the
* credentials to `onCredentials` unless the fiber already unwound. An expired
* code is replaced by a fresh one for as long as this fiber lives.
* @param run - the surfaces to drive and the sinks to report through.
*/
function beginOnboarding(run) {
	const { ctx, register, notify, persist, onCredentials, appId } = run;
	const floorMs = run.reissueFloorMs ?? REISSUE_FLOOR_MS;
	const announce = (line) => {
		notify(line);
		ctx.logger.info(line);
	};
	ctx.effect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		/** Drive one code to a scan, or to the reason it produced none. */
		const issue = async (round) => register({
			...REGISTRATION_PRESET,
			...appId === void 0 || appId === "" ? {} : { appId },
			signal,
			onQRCodeReady({ url, expireIn }) {
				const minutes = String(Math.round(expireIn / 60));
				announce(round === 0 ? `dsh-lark-bridge: 未配置应用凭证。用飞书扫下面的二维码创建应用（或在已登录飞书的浏览器打开链接），${minutes} 分钟内有效：` : `dsh-lark-bridge: 上一个二维码已过期，这是第 ${String(round + 1)} 个，同样 ${minutes} 分钟内有效：`);
				drawQrCode(url).then((drawn) => {
					if (signal.aborted) return;
					if (drawn !== void 0) notify(`\n${drawn}`);
					announce(`  ${url}\n`);
				});
			}
		});
		(async () => {
			for (let round = 0; !signal.aborted; round++) {
				const startedAt = Date.now();
				let result;
				try {
					result = await issue(round);
				} catch (error) {
					if (signal.aborted) return;
					if (rejectionCode(error) !== EXPIRED_CODE) {
						announce(`dsh-lark-bridge: 应用注册失败：${rejectionDetail(error)}（重启进程可重新发起）`);
						return;
					}
					await delay(floorMs - (Date.now() - startedAt), signal);
					continue;
				}
				if (signal.aborted) return;
				const scanned = result.user_info?.open_id;
				const credentials = {
					appId: result.client_id,
					appSecret: result.client_secret,
					...scanned === void 0 || scanned === "" ? {} : { registeredBy: scanned }
				};
				const persisted = await persist(credentials).catch((error) => {
					announce(`dsh-lark-bridge: 凭证持久化失败：${rejectionDetail(error)}`);
					return false;
				});
				if (signal.aborted) return;
				announce(persisted ? `dsh-lark-bridge: 应用 ${credentials.appId} 注册成功，凭证已写入用户设置。` + (credentials.registeredBy === void 0 ? "" : ` 注册者：${credentials.registeredBy}（需要收窄时可填入 senderAllowlist / approvers）。`) : `dsh-lark-bridge: 应用 ${credentials.appId} 注册成功，但当前组合没有 settings 存储——凭证仅本次进程有效。要跨重启保留，请设置 LARK_APP_ID/LARK_APP_SECRET。`);
				onCredentials(credentials);
				return;
			}
		})().catch((error) => {
			if (signal.aborted) return;
			announce(`dsh-lark-bridge: 应用注册失败：${rejectionDetail(error)}（重启进程可重新发起）`);
		});
		return () => {
			controller.abort();
		};
	}, "dsh-lark-bridge:onboarding");
}
//#endregion
//#region lib/types/form.js
/**
* Runtime form detection: which surface this plugin instance serves.
* @module dsh-lark-bridge/form
*/
/**
* Resolve this instance's form. `DSH_FORM` keeps its explicit override role
* (the WSL systemd unit sets it), but the Desktop 2.0.0 app hosts the harness
* inside its Electron main process and sets no DSH_* environment at all — the
* Electron runtime marker is the one signal that is always present there. A
* bare `dsh web` process stays the web form it always was.
*
* The profile default follows the form: the Desktop app manages a profile
* literally named `desktop`, so an instance that does not name one inherits
* the right profile instead of pretending to be `web`.
*/
function detectRuntimeForm() {
	const explicit = process.env.DSH_FORM;
	if (explicit === "desktop" || explicit === "web") return explicit;
	if (process.versions.electron !== void 0) return "desktop";
	return "web";
}
/** The profile an instance runs under when nothing names one explicitly. */
function defaultProfileFor(form) {
	return form === "desktop" ? "desktop" : "web";
}
//#endregion
//#region lib/types/runtime.js
/**
* Runtime boundary and Cordis activation for the plugin.
* @module dsh-lark-bridge/runtime
*/
/** The app-config endpoint for the bot's slash-command panel; the SDK has no method for it. */
const SLASH_COMMAND_API = "/open-apis/application/v7/app_slash_commands";
/**
* The thinking-process endpoint: `POST` opens one, `PUT` appends events, and a
* terminal `RUN_FINISHED` closes it without a further call.
*/
const COT_API = "/open-apis/im/v1/message_cot";
/** The user-settings namespace holding this plugin's section (onboarded credentials included). */
const SETTINGS_NAMESPACE = "dsh-lark-bridge";
/**
* Every reaction call is bounded.
*
* Reactions are cosmetic — they tell the user the message landed. They must
* never be able to hold up the turn, and the carrier gives no deadline of its
* own. A stalled reaction call happens to sit BEFORE the first instrumented
* stage of the inbound handler, so when it hangs the message is acknowledged
* and then nothing happens at all: no reply, no error, no diagnostic.
*/
const REACTION_TIMEOUT_MS = 1e4;
/**
* Race a promise against a deadline.
* @param work - the carrier call to bound.
* @param ms - how long it may take before it is abandoned.
* @param what - name used in the timeout error.
* @returns the call's result, or a rejection at the deadline.
*/
function withDeadline(work, ms, what) {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(/* @__PURE__ */ new Error(`dsh-lark-bridge: ${what} timed out after ${ms}ms`)), ms);
		timer.unref?.();
		work.then((value) => {
			clearTimeout(timer);
			resolve(value);
		}, (error) => {
			clearTimeout(timer);
			reject(error);
		});
	});
}
/**
* Narrow a resolved configuration to one carrying live credentials.
* @param config - resolved plugin configuration.
* @returns whether both credential fields are non-empty strings.
*/
function hasCredentials(config) {
	return typeof config.appId === "string" && config.appId !== "" && typeof config.appSecret === "string" && config.appSecret !== "";
}
/**
* Create the production Lark transport from resolved configuration.
* @param config - resolved plugin configuration with credentials.
* @returns the real `@larksuite/channel` client behind the bridge's port surface.
*/
function createLarkChannelPort(config, authorization) {
	const policy = { requireMention: config.requireMention };
	if (authorization.directSenders.size > 0) {
		policy.dmMode = "allowlist";
		policy.dmAllowlist = [...authorization.directSenders];
	}
	if (config.groupAllowlist.length > 0) policy.groupAllowlist = config.groupAllowlist;
	const options = {
		appId: config.appId,
		appSecret: config.appSecret,
		policy,
		source: "dsh-lark-bridge",
		resolveSenderNames: true
	};
	if (config.domain !== void 0) options.domain = config.domain;
	if (config.outbound?.allowedFileDirs !== void 0) options.outbound = { allowedFileDirs: config.outbound.allowedFileDirs };
	options.keepalive = {
		enabled: true,
		intervalMs: 15e3,
		onUnrecoverable: (error) => {
			const detail = error instanceof Error ? error.message : String(error);
			process.stderr.write(`dsh-lark-bridge: connection unrecoverable — restarting the process is likely needed: ${detail}\n`);
		}
	};
	const channel = createLarkChannel(options);
	const nativeAddReaction = channel.addReaction.bind(channel);
	const nativeRemoveReaction = channel.removeReaction.bind(channel);
	const raw = channel.rawClient;
	return Object.assign(channel, {
		async listSlashCommands() {
			return ((await raw.request({
				method: "GET",
				url: `${SLASH_COMMAND_API}?page_size=50`
			})).data?.items ?? []).filter((item) => typeof item.command === "string" && typeof item.command_id === "string").map((item) => ({
				command: item.command,
				commandId: item.command_id,
				...item.description?.default_value === void 0 ? {} : { description: item.description.default_value }
			}));
		},
		async deleteSlashCommand(commandId) {
			await raw.request({
				method: "DELETE",
				url: `${SLASH_COMMAND_API}/${commandId}`
			});
		},
		async createCot(chatId, options) {
			const response = await raw.request({
				method: "POST",
				url: `${COT_API}?receive_id_type=chat_id`,
				data: {
					receive_id: chatId,
					...options.replyTo === void 0 ? {} : { origin_message_id: options.replyTo },
					cot_hidden: options.hidden,
					enable_badge: false,
					update_feed_rank: false
				}
			});
			const cotId = response.data?.cot_id;
			const messageId = response.data?.message_id;
			if (cotId === void 0 || messageId === void 0) throw new Error("dsh-lark-bridge: the platform returned no cot_id/message_id");
			return {
				cotId,
				messageId
			};
		},
		async writeCotEvents(handle, events) {
			await raw.request({
				method: "PUT",
				url: COT_API,
				data: {
					events,
					message_id: handle.messageId,
					cot_id: handle.cotId
				}
			});
		},
		async createSlashCommand(command, description) {
			await raw.request({
				method: "POST",
				url: SLASH_COMMAND_API,
				data: {
					command,
					description: { default_value: description }
				}
			});
		},
		async addReaction(messageId, emojiType) {
			return await withDeadline(nativeAddReaction(messageId, emojiType), REACTION_TIMEOUT_MS, `addReaction(${emojiType})`);
		},
		async removeReaction(messageId, reactionId) {
			await withDeadline(nativeRemoveReaction(messageId, reactionId), REACTION_TIMEOUT_MS, "removeReaction");
		}
	});
}
/** Substitutable production boundaries; tests replace them with fakes. */
const internals = {
	createPort: createLarkChannelPort,
	registerApp,
	notify: (line) => void process.stderr.write(`${line}\n`)
};
/**
* Apply the plugin to its Cordis context. With credentials configured (entry
* config or a stored settings section) the transport connects directly;
* without them the official QR registration flow runs first and persists the
* scanned credentials through the host `settings` service when one is composed.
* @param ctx - Scoped plugin context; requires the `agents` service.
* @param config - Configuration resolved by Cordis from the exported schema.
*/
function apply(ctx, config) {
	let active = true;
	let started = false;
	ctx.effect(() => () => {
		active = false;
	}, "dsh-lark-bridge:lifetime");
	/**
	* Install the bridge once credentials are known, stating this channel's reach
	* on the console: who it serves is a security fact its operator must see, and
	* a groups-only channel (no owner configured yet) is a valid deployment.
	*/
	const start = (resolved) => {
		if (!active || started) return;
		started = true;
		const authorization = resolveAuthorization(resolved);
		internals.notify(describeAuthorization(authorization));
		const port = internals.createPort(resolved, authorization);
		installBridge(ctx, resolved, port, internals.notify, authorization, { fetchImpl: internals.fetchImpl });
		scheduleRestartNotice(port, internals.notify);
	};
	/**
	* Dual-end sync layer: control API + peer heartbeat. Failures degrade to a
	* log line — a dead sync layer must never take the Feishu channel down.
	*/
	const startSyncLayer = (resolved) => {
		if (!active) return;
		const form = detectRuntimeForm();
		const profile = process.env.DSH_PROFILE ?? defaultProfileFor(form);
		const bridgeVersion = process.env.npm_package_version ?? JSON.parse(readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8")).version ?? "dev";
		const harnessHome = process.env.DSH_HOME ?? (process.env.HOME === void 0 ? void 0 : `${process.env.HOME}/.dsh`);
		const token = `sync-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
		let started = false;
		startControlApi({
			profile,
			form,
			bridgeVersion,
			manifest: () => Promise.resolve().then(() => profile_manifest_exports).then((m) => m.readProfileManifest(harnessHome ?? `${os.homedir()}/.dsh`, profile))
		}, token, resolved.controlPort).then((server) => {
			if (!active) {
				server.close();
				return;
			}
			started = true;
			const manifestSnapshot = () => Promise.resolve().then(() => profile_manifest_exports).then(async (m) => {
				const read = await m.readProfileManifest(harnessHome ?? `${os.homedir()}/.dsh`, profile);
				return read === null ? void 0 : {
					profile: read.profile,
					dependencies: read.dependencies,
					bundles: read.bundles
				};
			}).catch(() => void 0);
			const publish = () => {
				manifestSnapshot().then((manifest) => heartbeat(selfEntry(form, profile, bridgeVersion, server.port, token, manifest), harnessHome)).catch(() => {});
			};
			publish();
			const timer = setInterval(publish, 15e3);
			timer.unref?.();
			const syncContext = {
				home: harnessHome,
				form,
				profile,
				bridgeVersion,
				controlPort: server.port,
				controlToken: token,
				harnessHome,
				credentials: resolved.appId !== void 0 && resolved.appSecret !== void 0 ? {
					appId: resolved.appId,
					appSecret: resolved.appSecret,
					...resolved.domain !== void 0 ? { domain: resolved.domain } : {}
				} : void 0
			};
			setSyncContext(syncContext);
			const renewPresenceTimer = setInterval(() => void Promise.resolve().then(() => bot_command_exports).then((m) => m.renewPresence(syncContext)).catch(() => {}), 6e4);
			renewPresenceTimer.unref?.();
			Promise.resolve().then(() => bot_command_exports).then((m) => m.renewPresence(syncContext)).catch(() => {});
			ctx.logger.info("dual-end sync layer up: profile=%s form=%s control=127.0.0.1:%s", profile, form, server.port);
			ctx.effect(() => () => {
				clearInterval(timer);
				clearInterval(renewPresenceTimer);
				server.close();
			}, "dsh-lark-bridge:sync-lifetime");
		}).catch((error) => {
			ctx.logger.error("dual-end sync layer failed to start (channel unaffected): %s", error instanceof Error ? error.message : error);
		});
		if (!started) return;
	};
	const bootstrap = async () => {
		await ctx.get("loader")?.await();
		if (!active) return;
		let resolved = resolveConfig(config);
		let persist = async (_app) => false;
		const settings = ctx.get("settings");
		if (settings !== void 0) try {
			const scope = settings.register(SETTINGS_NAMESPACE, Config, { base: config });
			resolved = resolveConfig(scope.get());
			persist = async (credentials) => {
				await scope.update(credentials);
				return true;
			};
		} catch (error) {
			ctx.logger.error("settings registration failed; continuing with entry config only: %s", error instanceof Error ? error.message : error);
		}
		try {
			const shared = await readSettings();
			const touched = Object.keys(shared).length;
			if (touched > 0) {
				resolved = resolveConfig({
					...resolved,
					...shared
				});
				ctx.logger.info("dual-end sync: %d shared key(s) overlaid onto the boot config", touched);
			}
		} catch (error) {
			ctx.logger.error("dual-end sync: shared settings overlay failed: %s", error instanceof Error ? error.message : error);
		}
		startSyncLayer(resolved);
		if (hasCredentials(resolved)) {
			start(resolved);
			return;
		}
		const base = resolved;
		beginOnboarding({
			ctx,
			register: internals.registerApp,
			notify: internals.notify,
			persist,
			onCredentials: (app) => {
				start({
					...base,
					...app
				});
			},
			appId: resolved.appId,
			...internals.reissueFloorMs === void 0 ? {} : { reissueFloorMs: internals.reissueFloorMs }
		});
	};
	bootstrap().catch((error) => {
		ctx.logger.error("dsh-lark-bridge bootstrap failed: %s", error instanceof Error ? error.message : error);
	});
}
//#endregion
//#region lib/types/index.js
/**
* Lark/Feishu IM bot channel for DeepSeek Harness: each chat drives its own
* agent, committed assistant output returns as chat messages, and approval
* questions become interactive cards.
* @module dsh-lark-bridge
*/
/** Cordis plugin name; keep this stable after publishing. */
const name = "dsh-lark-bridge";
/** Services that must exist before the plugin is applied. */
const inject = ["agents", "goals"];
//#endregion
export { Config as i, name as n, apply as r, inject as t };
