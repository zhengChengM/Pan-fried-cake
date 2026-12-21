/**
 * 排行榜服务：身份、地区、成绩上报、全国 / 省 / 市榜、好友榜。
 *
 * 部署后端后把 DEFAULT_BASE_URL 换成你的服务域名，并在抖音开放平台把它加入 request 合法域名。
 * 本地联调：浏览器控制台执行
 *   localStorage.setItem('pancake-sort.v1.apiBase', 'http://127.0.0.1:8000')
 * 即可让浏览器预览直连本机 FastAPI。
 */

import { sys } from 'cc';
import { DifficultyKey, GameMode } from '../core/PancakeGame';
import { loadBest } from '../core/Storage';
import {
    apiRequest,
    GeoPoint,
    getLocation,
    getRelationCloudData,
    platformLogin,
    setRelationCloudData,
} from './PlatformAdapter';

/** 线上服务地址：部署后替换这里 */
const DEFAULT_BASE_URL = 'https://pancake-sort.example.com';
/** 浏览器预览默认连本机服务，真机走 DEFAULT_BASE_URL */
const LOCAL_BASE_URL = 'http://127.0.0.1:8000';

const KEY_API_BASE = 'pancake-sort.v1.apiBase';
const KEY_UID = 'pancake-sort.v1.uid';
const KEY_OPENID = 'pancake-sort.v1.openid';
const KEY_NICKNAME = 'pancake-sort.v1.nickname';
const KEY_REGION = 'pancake-sort.v1.region';
const KEY_FRIEND_KV_PREFIX = 'pancakeBest';

export type BoardScope = 'national' | 'province' | 'city';
export type BoardMetric = 'steps' | 'time';

export interface Region {
    province: string;
    city: string;
}

export interface BoardRow {
    rank: number;
    openid: string;
    nickname: string;
    avatar: string;
    province: string;
    city: string;
    steps: number;
    time_ms: number;
}

export interface BoardResult {
    entries: BoardRow[];
    total: number;
    me: BoardRow | null;
}

export interface FriendBoardEntry {
    rank: number;
    openid: string;
    nickname: string;
    steps: number;
    timeMs: number;
    isMe: boolean;
}

export interface FriendBoard {
    available: boolean;
    entries: FriendBoardEntry[];
    message: string;
}

// ------------------------------------------------------------ 本地存储小工具

function readString(key: string): string | null {
    try {
        return sys.localStorage.getItem(key);
    } catch (e) {
        return null;
    }
}

function writeString(key: string, value: string): void {
    try {
        sys.localStorage.setItem(key, value);
    } catch (e) {
        // 存储不可用时忽略：不影响本局游戏
    }
}

function readJson(key: string): any {
    const raw = readString(key);
    if (!raw) {
        return null;
    }
    try {
        return JSON.parse(raw);
    } catch (e) {
        return null;
    }
}

function writeJson(key: string, value: any): void {
    try {
        writeString(key, JSON.stringify(value));
    } catch (e) {
        // 忽略
    }
}

function randomId(): string {
    let id = '';
    for (let i = 0; i < 24; i++) {
        id += Math.floor(Math.random() * 16).toString(16);
    }
    return id;
}

// ------------------------------------------------------------ 服务地址

export function getApiBase(): string {
    const override = readString(KEY_API_BASE);
    if (override) {
        return override;
    }
    return sys.isBrowser ? LOCAL_BASE_URL : DEFAULT_BASE_URL;
}

export function setApiBase(url: string): void {
    writeString(KEY_API_BASE, url);
}

// ------------------------------------------------------------ 身份

let identityPromise: Promise<string> | null = null;

export function getNickname(): string {
    const stored = readString(KEY_NICKNAME);
    if (stored) {
        return stored;
    }
    const uid = readString(KEY_UID) || '';
    const name = `煎饼玩家${uid.slice(-4) || '0000'}`;
    writeString(KEY_NICKNAME, name);
    return name;
}

async function resolveIdentity(): Promise<string> {
    const stored = readString(KEY_OPENID);
    if (stored) {
        return stored;
    }
    let uid = readString(KEY_UID);
    if (!uid) {
        uid = randomId();
        writeString(KEY_UID, uid);
    }

    // 有正式 AppID 时用 code2session 换真实 openid；服务端未配置时自动退回本地匿名 ID
    const code = await platformLogin();
    if (code) {
        try {
            const res = await apiRequest<{ openid: string }>(getApiBase(), '/api/v1/login', {
                method: 'POST',
                data: { code },
                timeout: 5000,
            });
            if (res && res.openid) {
                writeString(KEY_OPENID, res.openid);
                return res.openid;
            }
        } catch (e) {
            // 忽略：继续用匿名 ID
        }
    }
    return uid;
}

/** 玩家 ID：优先真实 openid，否则本地持久化的匿名 ID（同一设备稳定） */
export function getPlayerId(): Promise<string> {
    if (!identityPromise) {
        identityPromise = resolveIdentity();
    }
    return identityPromise;
}

// ------------------------------------------------------------ 地区

let regionPromise: Promise<Region | null> | null = null;

export function getRegion(): Region | null {
    const cached = readJson(KEY_REGION);
    if (cached && typeof cached.province === 'string') {
        return { province: cached.province, city: typeof cached.city === 'string' ? cached.city : '' };
    }
    return null;
}

export function setManualRegion(province: string, city = ''): void {
    writeJson(KEY_REGION, { province, city });
    regionPromise = Promise.resolve({ province, city });
}

async function doResolveRegion(): Promise<Region | null> {
    const cached = getRegion();
    if (cached && cached.province) {
        return cached;
    }
    let point: GeoPoint;
    try {
        point = await getLocation();
    } catch (e) {
        return null;
    }
    try {
        const res = await apiRequest<{ province: string; city: string }>(getApiBase(), '/api/v1/geo/resolve', {
            method: 'POST',
            data: { latitude: point.latitude, longitude: point.longitude },
            timeout: 6000,
        });
        if (res && res.province) {
            const region: Region = { province: res.province, city: res.city || '' };
            writeJson(KEY_REGION, region);
            return region;
        }
    } catch (e) {
        // 逆地理失败（无 key / 网络问题）→ 上层降级手选省份
    }
    return null;
}

/** 自动定位解析省 / 市；失败返回 null，由界面降级为手选省份 */
export function resolveRegion(): Promise<Region | null> {
    if (!regionPromise) {
        regionPromise = doResolveRegion();
    }
    return regionPromise;
}

/** 用户手选 / 重新授权定位后调用：清掉缓存重新解析 */
export function refreshRegion(): Promise<Region | null> {
    try {
        sys.localStorage.removeItem(KEY_REGION);
    } catch (e) {
        // 忽略
    }
    regionPromise = null;
    return resolveRegion();
}

export function hasApiBaseConfigured(): boolean {
    return getApiBase().indexOf('example.com') < 0;
}

/** 启动时静默预登录：提前完成 tt.login 与 openid 换取，失败静默不影响游戏 */
export function warmUpIdentity(): void {
    if (!hasApiBaseConfigured()) {
        return;
    }
    getPlayerId().catch(() => undefined);
}

// ------------------------------------------------------------ 成绩上报

export interface SubmitScoreParams {
    difficulty: DifficultyKey;
    mode: GameMode;
    steps: number;
    timeMs: number;
}

/** 上报一局成绩（失败静默，不阻塞结算） */
export async function submitScore(params: SubmitScoreParams): Promise<void> {
    const [openid, region] = await Promise.all([getPlayerId(), resolveRegion()]);
    await apiRequest(getApiBase(), '/api/v1/scores', {
        method: 'POST',
        data: {
            openid,
            nickname: getNickname(),
            avatar: '',
            province: region ? region.province : '',
            city: region ? region.city : '',
            difficulty: params.difficulty,
            mode: params.mode,
            steps: params.steps,
            time_ms: params.timeMs,
        },
        timeout: 6000,
    });
}

// ------------------------------------------------------------ 榜单查询

export interface BoardQuery {
    scope: BoardScope;
    metric: BoardMetric;
    difficulty: DifficultyKey;
    mode: GameMode;
    region: Region | null;
    page: number;
    pageSize: number;
}

export async function fetchBoard(query: BoardQuery): Promise<BoardResult> {
    const params: string[] = [
        `scope=${query.scope}`,
        `metric=${query.metric}`,
        `difficulty=${query.difficulty}`,
        `mode=${query.mode}`,
        `limit=${query.pageSize}`,
        `offset=${query.page * query.pageSize}`,
    ];
    if (query.region && query.scope !== 'national') {
        params.push(`province=${encodeURIComponent(query.region.province)}`);
    }
    if (query.region && query.scope === 'city' && query.region.city) {
        params.push(`city=${encodeURIComponent(query.region.city)}`);
    }
    try {
        params.push(`openid=${encodeURIComponent(await getPlayerId())}`);
    } catch (e) {
        // 拿不到 ID 时仍然可以看榜单，只是没有「我的排名」
    }

    const res = await apiRequest<BoardResult>(getApiBase(), `/api/v1/leaderboard?${params.join('&')}`, {
        method: 'GET',
        timeout: 6000,
    });
    return {
        entries: res && Array.isArray(res.entries) ? res.entries : [],
        total: res && typeof res.total === 'number' ? res.total : 0,
        me: res ? res.me : null,
    };
}

// ------------------------------------------------------------ 好友榜（关系链）

function friendKey(difficulty: DifficultyKey, mode: GameMode): string {
    return `${KEY_FRIEND_KV_PREFIX}_${difficulty}_${mode}`;
}

/** 通关后写入自己的关系链数据，好友拉榜时可见 */
export async function submitCloudBest(difficulty: DifficultyKey, mode: GameMode, steps: number, timeMs: number): Promise<void> {
    const value = JSON.stringify({ s: steps, t: timeMs, n: getNickname(), ts: Date.now() });
    await setRelationCloudData(friendKey(difficulty, mode), value);
}

/**
 * 好友榜：关系链接口只在正式 AppID + 开通权限后可用，测试号/浏览器会返回 available=false，
 * 界面据此展示提示文案而不是死循环报错。
 */
export async function fetchFriendBoard(
    difficulty: DifficultyKey,
    mode: GameMode,
    metric: BoardMetric,
): Promise<FriendBoard> {
    const items = await getRelationCloudData([friendKey(difficulty, mode)]);
    if (!items) {
        return { available: false, entries: [], message: '好友榜需要正式版 AppID 与关系链权限' };
    }

    const key = friendKey(difficulty, mode);
    const entries: FriendBoardEntry[] = [];
    for (const item of items) {
        const raw = item.kv[key];
        if (!raw) {
            continue;
        }
        let data: any;
        try {
            data = JSON.parse(raw);
        } catch (e) {
            continue;
        }
        const steps = Number(data && data.s);
        const timeMs = Number(data && data.t);
        if (!Number.isFinite(steps) || steps <= 0) {
            continue;
        }
        entries.push({
            rank: 0,
            openid: item.openid,
            nickname: item.nickname || (data && data.n) || '好友',
            steps,
            timeMs: Number.isFinite(timeMs) && timeMs > 0 ? timeMs : Number.POSITIVE_INFINITY,
            isMe: false,
        });
    }

    // 自己：用本地最佳成绩补进去，保证好友榜里能看到自己
    const best = loadBest(difficulty, mode);
    if (best) {
        entries.push({
            rank: 0,
            openid: 'me',
            nickname: `${getNickname()}（我）`,
            steps: best.steps,
            timeMs: best.timeMs && best.timeMs > 0 ? best.timeMs : Number.POSITIVE_INFINITY,
            isMe: true,
        });
    }

    entries.sort((a, b) => {
        if (metric === 'time') {
            if (a.timeMs !== b.timeMs) {
                return a.timeMs - b.timeMs;
            }
            return a.steps - b.steps;
        }
        if (a.steps !== b.steps) {
            return a.steps - b.steps;
        }
        return a.timeMs - b.timeMs;
    });
    for (let i = 0; i < entries.length; i++) {
        entries[i].rank = i + 1;
    }
    return { available: true, entries, message: '' };
}
