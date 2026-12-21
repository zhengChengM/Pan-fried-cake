/**
 * 平台适配层：把微信 / 抖音 / 浏览器的差异收在一处。
 * 平台 API 通过 globalThis 取，避免平台类型声明污染编辑器；平台私有分支用条件编译注释包裹。
 */

import { sys } from 'cc';

function hostApi(name: string): any {
    const g: any = typeof globalThis !== 'undefined' ? globalThis : undefined;
    return g ? g[name] : undefined;
}

/** 轻震动反馈：翻转、过关时用；浏览器预览下静默忽略 */
export function vibrateShort(): void {
    // #if WECHAT
    const wx = hostApi('wx');
    if (wx && wx.vibrateShort) {
        wx.vibrateShort({ type: 'light', fail: () => undefined });
        return;
    }
    // #endif

    // #if BYTEDANCE
    const tt = hostApi('tt');
    if (tt && tt.vibrateShort) {
        tt.vibrateShort({ fail: () => undefined });
        return;
    }
    // #endif
}

/** 当前平台名，方便埋点与调试 */
export function platformName(): string {
    if (sys.platform === sys.Platform.WECHAT_GAME) {
        return 'wechat';
    }
    if (sys.platform === sys.Platform.BYTEDANCE_MINI_GAME) {
        return 'bytedance';
    }
    return 'web';
}

/**
 * 主动分享（MVP 先留入口，不阻塞玩法）：
 * 微信侧对应 wx.shareAppMessage，抖音侧对应 tt.shareAppMessage，
 * 正式接入时还需要把回调挂到右上角菜单的「转发」上。
 */
export function shareScore(steps: number, optimal: number): void {
    const title = `我用 ${steps} 步排好了 ${optimal} 步的煎饼，你来试试？`;
    // #if WECHAT
    const wx = hostApi('wx');
    if (wx && wx.shareAppMessage) {
        wx.shareAppMessage({ title });
        return;
    }
    // #endif
    // #if BYTEDANCE
    const tt = hostApi('tt');
    if (tt && tt.shareAppMessage) {
        tt.shareAppMessage({ title });
        return;
    }
    // #endif
    console.log('[share]', title);
}

// ------------------------------------------------------------ 网络

export interface ApiRequestOptions {
    method?: 'GET' | 'POST';
    data?: any;
    timeout?: number;
}

/** 把字符串、ArrayBuffer 统一解析成对象；不是 JSON 就原样返回 */
function parsePayload(payload: any): any {
    if (typeof payload === 'string') {
        try {
            return JSON.parse(payload);
        } catch (e) {
            return payload;
        }
    }
    return payload;
}

/**
 * 统一网络请求：抖音 tt.request / 微信 wx.request / 浏览器 fetch。
 * baseUrl 与 path 分开传，方便统一替换部署地址。
 */
export function apiRequest<T>(baseUrl: string, path: string, options: ApiRequestOptions = {}): Promise<T> {
    const url = `${baseUrl.replace(/\/+$/, '')}${path}`;
    const method = options.method ?? 'GET';
    const timeout = options.timeout ?? 5000;

    return new Promise<T>((resolve, reject) => {
        const handle = (status: number, payload: any) => {
            if (status < 200 || status >= 300) {
                reject(new Error(`HTTP ${status}`));
                return;
            }
            resolve(parsePayload(payload) as T);
        };

        // #if BYTEDANCE
        const tt = hostApi('tt');
        if (tt && tt.request) {
            tt.request({
                url,
                method,
                data: options.data,
                timeout,
                header: { 'content-type': 'application/json' },
                success: (res: any) => handle(res.statusCode ?? res.status ?? 200, res.data),
                fail: (err: any) => reject(new Error(err && err.errMsg ? err.errMsg : 'request failed')),
            });
            return;
        }
        // #endif

        // #if WECHAT
        const wx = hostApi('wx');
        if (wx && wx.request) {
            wx.request({
                url,
                method,
                data: options.data,
                timeout,
                header: { 'content-type': 'application/json' },
                success: (res: any) => handle(res.statusCode ?? 200, res.data),
                fail: (err: any) => reject(new Error(err && err.errMsg ? err.errMsg : 'request failed')),
            });
            return;
        }
        // #endif

        const fetchFn = (globalThis as any).fetch;
        if (!fetchFn) {
            reject(new Error('当前环境不支持网络请求'));
            return;
        }
        fetchFn(url, {
            method,
            headers: { 'content-type': 'application/json' },
            body: method === 'GET' ? undefined : JSON.stringify(options.data ?? {}),
        })
            .then((resp: any) => resp.text().then((text: string) => handle(resp.status, text)))
            .catch((err: any) => reject(err instanceof Error ? err : new Error(String(err))));
    });
}

// ------------------------------------------------------------ 定位 / 登录

export interface GeoPoint {
    latitude: number;
    longitude: number;
}

/** 获取当前经纬度（gcj02）。浏览器预览走 navigator.geolocation，失败时由上层降级手选地区。 */
export function getLocation(): Promise<GeoPoint> {
    return new Promise<GeoPoint>((resolve, reject) => {
        // #if BYTEDANCE
        const tt = hostApi('tt');
        if (tt && tt.getLocation) {
            tt.getLocation({
                type: 'gcj02',
                success: (res: any) => resolve({ latitude: res.latitude, longitude: res.longitude }),
                fail: (err: any) => reject(new Error(err && err.errMsg ? err.errMsg : '定位失败')),
            });
            return;
        }
        // #endif

        // #if WECHAT
        const wx = hostApi('wx');
        if (wx && wx.getLocation) {
            wx.getLocation({
                type: 'gcj02',
                success: (res: any) => resolve({ latitude: res.latitude, longitude: res.longitude }),
                fail: (err: any) => reject(new Error(err && err.errMsg ? err.errMsg : '定位失败')),
            });
            return;
        }
        // #endif

        const nav = (globalThis as any).navigator;
        if (nav && nav.geolocation) {
            nav.geolocation.getCurrentPosition(
                (pos: any) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
                (err: any) => reject(new Error(err && err.message ? err.message : '定位失败')),
                { timeout: 6000 },
            );
            return;
        }
        reject(new Error('当前环境不支持定位'));
    });
}

/** 换取登录 code（服务端再换 openid）；不支持或失败时返回 null，由上层用本地匿名 ID。 */
export function platformLogin(): Promise<string | null> {
    return new Promise<string | null>((resolve) => {
        // #if BYTEDANCE
        const tt = hostApi('tt');
        if (tt && tt.login) {
            tt.login({
                success: (res: any) => resolve(res && res.code ? res.code : null),
                fail: () => resolve(null),
            });
            return;
        }
        // #endif

        // #if WECHAT
        const wx = hostApi('wx');
        if (wx && wx.login) {
            wx.login({
                success: (res: any) => resolve(res && res.code ? res.code : null),
                fail: () => resolve(null),
            });
            return;
        }
        // #endif

        resolve(null);
    });
}

// ------------------------------------------------------------ 关系链（好友榜）

export interface RelationCloudItem {
    openid: string;
    nickname: string;
    avatarUrl: string;
    kv: Record<string, string>;
}

/** 写入自己的关系链数据；测试号 / 浏览器下返回 false */
export function setRelationCloudData(key: string, value: string): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
        // #if BYTEDANCE
        const tt = hostApi('tt');
        if (tt && tt.setUserCloudStorage) {
            tt.setUserCloudStorage({
                KVDataList: [{ key, value }],
                success: () => resolve(true),
                fail: () => resolve(false),
            });
            return;
        }
        // #endif

        // #if WECHAT
        const wx = hostApi('wx');
        if (wx && wx.setUserCloudStorage) {
            wx.setUserCloudStorage({
                KVDataList: [{ key, value }],
                success: () => resolve(true),
                fail: () => resolve(false),
            });
            return;
        }
        // #endif

        resolve(false);
    });
}

function normalizeRelationData(res: any): RelationCloudItem[] {
    const raw = (res && (res.dataList || (res.data && res.data.dataList) || res.KVDataList)) || [];
    const items: RelationCloudItem[] = [];
    for (const item of raw) {
        const kvArray = item.KVDataList || [];
        const kv: Record<string, string> = {};
        for (const pair of kvArray) {
            if (pair && typeof pair.key === 'string') {
                kv[pair.key] = String(pair.value === undefined || pair.value === null ? '' : pair.value);
            }
        }
        items.push({
            openid: item.openid || item.openId || '',
            nickname: item.nickname || '',
            avatarUrl: item.avatarUrl || item.avatar || '',
            kv,
        });
    }
    return items;
}

/** 读取好友的关系链数据；接口不可用（未配置权限 / 测试号）时返回 null 以便降级提示 */
export function getRelationCloudData(keyList: string[]): Promise<RelationCloudItem[] | null> {
    return new Promise<RelationCloudItem[] | null>((resolve) => {
        // #if BYTEDANCE
        const tt = hostApi('tt');
        if (tt && tt.getCloudStorageByRelation) {
            tt.getCloudStorageByRelation({
                keyList,
                success: (res: any) => resolve(normalizeRelationData(res)),
                fail: () => resolve(null),
            });
            return;
        }
        // #endif

        // #if WECHAT
        const wx = hostApi('wx');
        if (wx && wx.getFriendCloudStorage) {
            wx.getFriendCloudStorage({
                keyList,
                success: (res: any) => resolve(normalizeRelationData(res)),
                fail: () => resolve(null),
            });
            return;
        }
        // #endif

        resolve(null);
    });
}
