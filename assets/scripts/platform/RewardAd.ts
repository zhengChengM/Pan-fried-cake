/**
 * 激励视频广告封装（抖音小游戏）。
 *
 * 目前 adUnitId 是占位常量：未填写时 showRewardAd 直接返回 false，游戏侧只提示“广告暂未开放”，
 * 不会卡住流程；浏览器预览下视为广告已看完，方便本地调试奖励逻辑。
 * 开通流量主后，把 AD_UNIT_ID 换成真实广告位 ID 即可，无需改其他代码。
 */

import { sys } from 'cc';

/** 抖音开放平台 → 流量主 → 激励视频广告位 ID（占位，待替换） */
const AD_UNIT_ID = '';

function hostApi(name: string): any {
    const g: any = typeof globalThis !== 'undefined' ? globalThis : undefined;
    return g ? g[name] : undefined;
}

let adInstance: any = null;

/** 广告位是否已配置真实 ID */
export function isRewardAdConfigured(): boolean {
    return AD_UNIT_ID.length > 0;
}

/**
 * 播放激励视频。返回 true 表示完整看完，可以发奖；false 表示未看完、无广告或平台不支持。
 */
export function showRewardAd(): Promise<boolean> {
    // 浏览器/编辑器预览没有广告 SDK，直接放行，便于验证奖励流程
    if (sys.isBrowser) {
        return Promise.resolve(true);
    }

    const tt = hostApi('tt');
    if (!tt || typeof tt.createRewardedVideoAd !== 'function' || !isRewardAdConfigured()) {
        return Promise.resolve(false);
    }

    if (!adInstance) {
        adInstance = tt.createRewardedVideoAd({ adUnitId: AD_UNIT_ID });
    }

    return new Promise<boolean>((resolve) => {
        let settled = false;
        let cleanup = () => undefined as void;
        const finish = (granted: boolean) => {
            if (settled) {
                return;
            }
            settled = true;
            cleanup();
            resolve(granted);
        };
        const onClose = (res: any) => finish(!!(res && res.isEnded));
        const onError = () => finish(false);

        cleanup = () => {
            adInstance?.offClose?.(onClose);
            adInstance?.offError?.(onError);
        };

        adInstance.onClose?.(onClose);
        adInstance.onError?.(onError);

        adInstance
            .show()
            .then(() => undefined)
            .catch(() => {
                // 首次播放需要先拉取素材，拉取失败就按无广告处理
                adInstance
                    .load()
                    .then(() => adInstance.show())
                    .then(() => undefined)
                    .catch(() => finish(false));
            });
    });
}
