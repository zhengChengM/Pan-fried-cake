/**
 * 唯一的入口组件：挂在场景 Canvas 上。
 * 负责设定设计分辨率、准备音效、创建 GameScene，并在窗口尺寸变化时重新排版。
 */

import { _decorator, Component, ResolutionPolicy, UITransform, view } from 'cc';
import { AudioManager } from './audio/AudioManager';
import { GameScene } from './game/GameScene';
import { warmUpIdentity } from './platform/LeaderboardService';
import { createNode } from './ui/UIFactory';

const { ccclass } = _decorator;

const DESIGN_WIDTH = 720;
const DESIGN_HEIGHT = 1280;

@ccclass('GameRoot')
export class GameRoot extends Component {
    private scene: GameScene | null = null;

    start(): void {
        // 竖屏 720×1280，按宽度适配：更高的屏幕多出来的高度交给弹性布局消化
        view.setDesignResolutionSize(DESIGN_WIDTH, DESIGN_HEIGHT, ResolutionPolicy.FIXED_WIDTH);

        const sfx = new AudioManager();
        sfx.attach(this.node);

        const sceneNode = createNode('GameScene', this.node);
        sceneNode.active = false;
        const scene = sceneNode.addComponent(GameScene);
        scene.init(this.node, sfx);
        sceneNode.active = true;
        this.scene = scene;

        view.on('canvas-resize', this.onResize, this);
        view.on('design-resolution-changed', this.onResize, this);

        // 静默自动登录，提前换取 openid；不会阻塞首屏
        warmUpIdentity();

        // 首帧之后 Canvas 尺寸才真正稳定，这里补一次排版
        this.scheduleOnce(() => this.onResize(), 0);
    }

    onDestroy(): void {
        view.off('canvas-resize', this.onResize, this);
        view.off('design-resolution-changed', this.onResize, this);
        this.unscheduleAllCallbacks();
    }

    private onResize(): void {
        if (!this.scene) {
            return;
        }
        const size = this.node.getComponent(UITransform)?.contentSize;
        if (!size) {
            return;
        }
        this.scene.relayout(size.width, size.height);
    }
}
