/**
 * 界面层：HUD（顶部信息 + 底部按钮）、难度选择、过关弹窗、失败弹窗。
 * 全部由代码创建，不依赖预制体；GameScene 只负责调这里的方法。
 */

import { BlockInputEvents, Color, Graphics, Label, Node, Tween, tween, UIOpacity, UITransform, Vec3 } from 'cc';
import { DIFFICULTIES, DifficultyConfig, DifficultyKey, GameMode, getDifficulty } from '../core/PancakeGame';
import { loadBest } from '../core/Storage';
import { BoardRow, fetchBoard } from '../platform/LeaderboardService';
import { ButtonView, createLabel, createNode, createPanel, drawRoundRect, drawVerticalGradient, formatDuration, hexColor } from './UIFactory';
import { LeaderboardPanel } from './LeaderboardPanel';

const COLOR_BG_TOP = '#2A1E1A';
const COLOR_BG_BOTTOM = '#150E0C';
const COLOR_CARD = '#2E2521';
const COLOR_CARD_BORDER = '#4A3830';
const COLOR_TEXT = '#F6E9D8';
const COLOR_TEXT_DIM = '#B9A695';
const COLOR_PRIMARY = '#E0913F';
const COLOR_DANGER = '#D2555A';
const COLOR_STAR_ON = '#FFC94D';
const COLOR_STAR_OFF = '#4A3D37';

export interface UIManagerCallbacks {
    onSelectDifficulty(diff: DifficultyKey, mode: GameMode): void;
    onBackToMenu(): void;
    onUndo(): void;
    onRestart(): void;
    onNextRound(): void;
    onRetry(): void;
    /** 看广告换取最优解提示 */
    onHint(): void;
    /** 限步失败后看广告 +2 步复活 */
    onReviveAd(): void;
    /** 限步失败后看广告撤销一步 */
    onUndoAd(): void;
}

/** 压缩后的难度行：一行展示难度、煎饼数量与最佳记录 */
class DifficultyRow {
    readonly node: Node;
    private readonly infoLabel: Label;
    private readonly starsLabel: Label;
    private readonly bestLabel: Label;

    constructor(parent: Node, cfg: DifficultyConfig, onPick: () => void) {
        const width = 600;
        const height = 104;
        this.node = createPanel(parent, width, height, 22, hexColor(COLOR_CARD), hexColor(COLOR_CARD_BORDER));

        // 左侧难度色条
        const bar = createNode('Accent', this.node, 12, height - 40);
        const barGraphics = bar.addComponent(Graphics);
        drawRoundRect(barGraphics, 12, height - 40, 6, hexColor(cfg.accent));
        bar.setPosition(new Vec3(-width / 2 + 24, 0, 0));

        const nameLabel = createLabel(this.node, cfg.name, 32, hexColor(COLOR_TEXT), {
            bold: true,
            align: 'left',
            width: 150,
        });
        nameLabel.node.setPosition(new Vec3(-width / 2 + 52 + 75, 20, 0));

        this.infoLabel = createLabel(
            this.node,
            `${cfg.minCount}–${cfg.maxCount} 个煎饼 · ${cfg.minOptimal}–${cfg.maxOptimal} 步`,
            20,
            hexColor(COLOR_TEXT_DIM),
            { align: 'left', width: 320 },
        );
        this.infoLabel.node.setPosition(new Vec3(-width / 2 + 52 + 160, -20, 0));

        this.starsLabel = createLabel(this.node, '', 26, hexColor(COLOR_STAR_ON), { align: 'right', width: 140 });
        this.starsLabel.node.setPosition(new Vec3(width / 2 - 110, 18, 0));

        this.bestLabel = createLabel(this.node, '', 20, hexColor(COLOR_TEXT_DIM), { align: 'right', width: 140 });
        this.bestLabel.node.setPosition(new Vec3(width / 2 - 110, -20, 0));

        const arrow = createLabel(this.node, '›', 38, hexColor(COLOR_TEXT_DIM));
        arrow.node.setPosition(new Vec3(width / 2 - 26, 0, 0));

        this.node.on(Node.EventType.TOUCH_END, onPick, this);
    }

    refresh(best: { stars: number; steps: number } | null): void {
        if (!best || best.steps <= 0) {
            this.starsLabel.string = '';
            this.bestLabel.string = '暂无记录';
            this.bestLabel.color = hexColor(COLOR_TEXT_DIM);
            return;
        }
        this.starsLabel.string = '★'.repeat(best.stars) + '☆'.repeat(3 - best.stars);
        this.bestLabel.string = `最佳 ${best.steps} 步`;
        this.bestLabel.color = hexColor(COLOR_TEXT);
    }
}

/** 首页排行榜里的一行 */
class HomeRankRow {
    readonly node: Node;
    private readonly background: Graphics;
    private readonly width = 560;
    private rankLabel: Label;
    private nameLabel: Label;
    private valueLabel: Label;

    constructor(parent: Node) {
        this.node = createNode('HomeRankRow', parent, this.width, 66);
        this.background = this.node.addComponent(Graphics);

        this.rankLabel = createLabel(this.node, '', 26, hexColor(COLOR_TEXT_DIM), { bold: true, width: 50, align: 'center' });
        this.rankLabel.node.setPosition(new Vec3(-this.width / 2 + 32, 0, 0));

        const nameWidth = this.width - 50 - 170 - 30;
        this.nameLabel = createLabel(this.node, '', 24, hexColor(COLOR_TEXT), { align: 'left', width: nameWidth });
        this.nameLabel.node.setPosition(new Vec3(-this.width / 2 + 62 + nameWidth / 2, 0, 0));

        this.valueLabel = createLabel(this.node, '', 22, hexColor(COLOR_STAR_ON), { align: 'right', width: 160 });
        this.valueLabel.node.setPosition(new Vec3(this.width / 2 - 95, 0, 0));
    }

    set(entry: BoardRow | null, even: boolean): void {
        if (!entry) {
            this.node.active = false;
            return;
        }
        this.node.active = true;
        this.background.clear();
        drawRoundRect(this.background, this.width, 66, 16, hexColor(even ? '#332823' : '#2A211D'));
        this.rankLabel.string = `${entry.rank}`;
        this.rankLabel.color = hexColor(entry.rank === 1 ? COLOR_STAR_ON : entry.rank === 2 ? '#D8DEE9' : entry.rank === 3 ? '#E0A06A' : COLOR_TEXT_DIM);
        this.nameLabel.string = shortRegion(entry.nickname, entry.city || entry.province);
        this.valueLabel.string = `${entry.steps} 步 · ${formatDuration(entry.time_ms, 2)}`;
    }
}

/** 榜单里把昵称和地区拼在一起 */
function shortRegion(nickname: string, region: string): string {
    const clean = (region || '').replace(/(壮族自治区|回族自治区|维吾尔自治区|特别行政区|自治区|省|市)$/, '');
    return clean ? `${nickname || '匿名玩家'} · ${clean}` : nickname || '匿名玩家';
}

export class UIManager {
    callbacks: UIManagerCallbacks | null = null;

    private readonly root: Node;
    private width = 720;
    private height = 1280;

    private readonly hudLayer: Node;
    private readonly menuLayer: Node;
    private readonly winLayer: Node;
    private readonly failLayer: Node;

    private difficultyLabel!: Label;
    private stepsLabel!: Label;
    private undoButton!: ButtonView;
    private hintButton!: ButtonView;
    private restartButton!: ButtonView;
    private backButton!: ButtonView;
    private leaderboard!: LeaderboardPanel;

    /** HUD 当前数值，时间和步数都从这里拼字符串，避免互相覆盖 */
    private hudDiffName = '';
    private hudCount = 0;
    private hudMoves = 0;
    private hudOptimal = 0;
    private hudBudget = Number.POSITIVE_INFINITY;
    private hudTimeMs = 0;

    private mode: GameMode = 'classic';
    private modeButtons: { classic: ButtonView; limited: ButtonView } = {} as any;
    private readonly diffRows: DifficultyRow[] = [];

    /** 首页：开始挑战 / 排行榜 两个 tab 的内容区 */
    private menuTab: 'challenge' | 'rank' = 'challenge';
    private menuTabChallenge!: ButtonView;
    private menuTabRank!: ButtonView;
    private challengeContent!: Node;
    private rankContent!: Node;
    private selectedDiff: DifficultyKey = 'easy';

    /** 首页排名卡 */
    private rankCard!: Node;
    private rankBadgeLabel!: Label;
    private rankTitleLabel!: Label;
    private rankSubLabel!: Label;

    /** 首页榜单 tab 的列表与状态 */
    private readonly homeRows: HomeRankRow[] = [];
    private homeStatusLabel!: Label;
    private homeSeq = 0;
    private fullBoardButton!: ButtonView;

    private winTitle!: Label;
    private winStars: Label[] = [];
    private winDetail!: Label;
    private winRecord!: Label;
    private failDetail!: Label;
    private winCard!: Node;
    private failCard!: Node;
    private adUndoButton!: ButtonView;

    private toastLayer!: Node;
    private toastPanel!: Node;
    private toastLabel!: Label;
    private toastOpacity!: UIOpacity;

    constructor(root: Node) {
        this.root = root;

        // HUD 不拦截点击，否则会挡住下面的煎饼；三个弹窗层需要拦截
        this.hudLayer = this.createLayer('HUD', false);
        this.menuLayer = this.createLayer('Menu', true);
        this.winLayer = this.createLayer('Win', true);
        this.failLayer = this.createLayer('Fail', true);

        this.buildHud();
        this.buildMenu();
        this.buildWinPanel();
        this.buildFailPanel();
        this.buildToast();
        this.leaderboard = new LeaderboardPanel(this.root, this.width, this.height);

        this.hideMenu();
        this.hidePopups();
    }

    // ---------------------------------------------------------------- 布局

    relayout(width: number, height: number): void {
        this.width = width;
        this.height = height;
        for (const layer of [this.hudLayer, this.menuLayer, this.winLayer, this.failLayer, this.toastLayer]) {
            layer.getComponent(UITransform)?.setContentSize(width, height);
        }
        this.layoutHud();
        this.layoutMenu();
        this.toastPanel?.setPosition(0, -height / 2 + 300, 0);
        this.leaderboard.relayout(width, height);
    }

    // ---------------------------------------------------------------- HUD

    /** 更新顶部信息；budget 为 Infinity 时只显示最优步数 */
    setHud(diffName: string, count: number, moves: number, optimal: number, budget: number): void {
        this.hudDiffName = diffName;
        this.hudCount = count;
        this.hudMoves = moves;
        this.hudOptimal = optimal;
        this.hudBudget = budget;
        this.renderHud();
    }

    /** 刷新本局用时（毫秒），由 GameScene 每十分之一秒调用一次 */
    setTime(timeMs: number): void {
        this.hudTimeMs = Math.max(0, timeMs);
        this.renderHud();
    }

    private renderHud(): void {
        this.difficultyLabel.string = `${this.hudDiffName} · ${this.hudCount} 个煎饼`;
        const timeText = `　用时 ${formatDuration(this.hudTimeMs)}`;
        if (Number.isFinite(this.hudBudget)) {
            this.stepsLabel.string = `步数 ${this.hudMoves} / 预算 ${this.hudBudget}　最优 ${this.hudOptimal}${timeText}`;
            this.stepsLabel.color = hexColor(this.hudMoves >= this.hudBudget ? COLOR_DANGER : COLOR_TEXT);
        } else {
            this.stepsLabel.string = `步数 ${this.hudMoves} / 最优 ${this.hudOptimal}${timeText}`;
            this.stepsLabel.color = hexColor(COLOR_TEXT);
        }
    }

    bounceSteps(): void {
        const node = this.stepsLabel.node;
        Tween.stopAllByTarget(node);
        node.setScale(1, 1, 1);
        tween(node)
            .to(0.08, { scale: new Vec3(1.16, 1.16, 1) }, { easing: 'quadOut' })
            .to(0.12, { scale: new Vec3(1, 1, 1) }, { easing: 'quadIn' })
            .start();
    }

    setUndoEnabled(enabled: boolean): void {
        this.undoButton.setEnabled(enabled);
    }

    setRestartEnabled(enabled: boolean): void {
        this.restartButton.setEnabled(enabled);
    }

    /** 提示按钮：每局只能免费用一次，用完置灰 */
    setHintEnabled(enabled: boolean): void {
        this.hintButton.setEnabled(enabled);
    }

    /** 轻量提示条，用于“广告暂未开放”“已恢复 2 步”等反馈 */
    showToast(message: string): void {
        this.toastLabel.string = message;
        this.toastLayer.active = true;
        Tween.stopAllByTarget(this.toastOpacity);
        this.toastOpacity.opacity = 255;
        tween(this.toastOpacity)
            .delay(1.4)
            .to(0.35, { opacity: 0 })
            .call(() => {
                this.toastLayer.active = false;
            })
            .start();
    }

    setHudVisible(visible: boolean): void {
        this.hudLayer.active = visible;
    }

    // ---------------------------------------------------------------- 难度选择

    showMenu(): void {
        this.refreshDiffRows();
        this.menuLayer.active = true;
        this.setMode(this.mode);
        this.selectMenuTab(this.menuTab);
        this.refreshHomeRank();
    }

    hideMenu(): void {
        this.menuLayer.active = false;
    }

    get menuVisible(): boolean {
        return this.menuLayer.active;
    }

    setMode(mode: GameMode): void {
        this.mode = mode;
        this.modeButtons.classic.setActive(mode === 'classic');
        this.modeButtons.limited.setActive(mode === 'limited');
    }

    // ---------------------------------------------------------------- 弹窗

    showWin(stars: number, moves: number, optimal: number, newRecord: boolean, timeMs: number): void {
        this.winTitle.string = stars > 0 ? '过关！' : '勉强过关';
        for (let i = 0; i < 3; i++) {
            const on = i < stars;
            this.winStars[i].string = on ? '★' : '☆';
            this.winStars[i].color = hexColor(on ? COLOR_STAR_ON : COLOR_STAR_OFF);
        }
        this.winDetail.string = `本局 ${moves} 步 · 用时 ${formatDuration(timeMs)}\n最优 ${optimal} 步`;
        this.winRecord.string = newRecord ? '刷新了最佳记录！' : '';
        this.winLayer.active = true;
        this.popIn(this.winCard);
    }

    showFail(optimal: number, budget: number, canUndo: boolean): void {
        this.failDetail.string = `预算 ${budget} 步 · 最优解法 ${optimal} 步`;
        this.adUndoButton.setEnabled(canUndo);
        this.failLayer.active = true;
        this.popIn(this.failCard);
    }

    hidePopups(): void {
        this.winLayer.active = false;
        this.failLayer.active = false;
    }

    /** 弹窗卡片弹出动画 */
    private popIn(node: Node): void {
        Tween.stopAllByTarget(node);
        node.setScale(0.88, 0.88, 1);
        tween(node).to(0.2, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    }

    // ---------------------------------------------------------------- 构建

    private createLayer(name: string, blockInput: boolean): Node {
        const layer = createNode(name, this.root, this.width, this.height);
        if (blockInput) {
            layer.addComponent(BlockInputEvents);
        }
        return layer;
    }

    private buildHud(): void {
        this.difficultyLabel = createLabel(this.hudLayer, '', 34, hexColor(COLOR_TEXT), { bold: true });
        this.stepsLabel = createLabel(this.hudLayer, '', 26, hexColor(COLOR_TEXT_DIM));

        const bottom = createNode('BottomBar', this.hudLayer, this.width, 200);
        this.undoButton = new ButtonView(bottom, '撤销', 158, 88, {
            fill: '#332823',
            fontSize: 28,
            variant: 'soft',
            stroke: '#4F7FB0',
            icon: '↺',
        });
        this.undoButton.onClick(() => this.callbacks?.onUndo());

        this.hintButton = new ButtonView(bottom, '提示', 158, 88, {
            fill: '#332823',
            fontSize: 28,
            variant: 'soft',
            stroke: '#6FA36B',
            icon: '?',
        });
        this.hintButton.onClick(() => this.callbacks?.onHint());

        this.restartButton = new ButtonView(bottom, '重开', 158, 88, {
            fill: '#332823',
            fontSize: 28,
            variant: 'soft',
            stroke: '#C08A4A',
            icon: '↻',
        });
        this.restartButton.onClick(() => this.callbacks?.onRestart());

        this.backButton = new ButtonView(bottom, '返回', 158, 88, {
            fill: '#332823',
            fontSize: 28,
            variant: 'outline',
            stroke: '#6B5E57',
            icon: '‹',
        });
        this.backButton.onClick(() => this.callbacks?.onBackToMenu());

        this.layoutHud();
    }

    private layoutHud(): void {
        const halfH = this.height / 2;
        this.difficultyLabel.node.setPosition(0, halfH - 70, 0);
        this.stepsLabel.node.setPosition(0, halfH - 126, 0);

        const bottom = this.hudLayer.getChildByName('BottomBar');
        if (bottom) {
            bottom.setPosition(0, -halfH + 100, 0);
            const gap = 18;
            const width = 158;
            const totalWidth = width * 4 + gap * 3;
            const startX = -totalWidth / 2 + width / 2;
            this.undoButton.node.setPosition(startX, 0, 0);
            this.hintButton.node.setPosition(startX + (width + gap), 0, 0);
            this.restartButton.node.setPosition(startX + (width + gap) * 2, 0, 0);
            this.backButton.node.setPosition(startX + (width + gap) * 3, 0, 0);
        }
    }

    private buildMenu(): void {
        const bg = createNode('MenuBg', this.menuLayer, 0, 0);
        const g = bg.addComponent(Graphics);
        drawVerticalGradient(g, 900, 2200, hexColor(COLOR_BG_TOP, 250), hexColor(COLOR_BG_BOTTOM, 250));
        bg.setPosition(0, 0, 0);

        const title = createLabel(this.menuLayer, '煎饼排序', 64, hexColor(COLOR_TEXT), { bold: true });
        title.node.name = 'Title';

        const subtitle = createLabel(this.menuLayer, '点击煎饼翻面 · 小的在上', 22, hexColor(COLOR_TEXT_DIM));
        subtitle.node.name = 'Subtitle';

        // 右上角一摞小煎饼，作为标题旁的动态装饰
        const deco = createNode('DecoStack', this.menuLayer, 140, 120);
        this.drawDecoStack(deco.addComponent(Graphics));
        Tween.stopAllByTarget(deco);
        tween(deco)
            .repeatForever(
                tween(deco)
                    .to(1.3, { scale: new Vec3(1.06, 0.94, 1) }, { easing: 'sineInOut' })
                    .to(1.3, { scale: new Vec3(1, 1, 1) }, { easing: 'sineInOut' }),
            )
            .start();

        this.buildRankCard();

        this.menuTabChallenge = new ButtonView(this.menuLayer, '开始挑战', 260, 72, {
            fill: '#2A211D',
            textColor: '#B9A695',
            fontSize: 28,
            variant: 'tab',
            stroke: COLOR_CARD_BORDER,
            activeFill: '#3A2F29',
            activeTextColor: '#FFC94D',
            icon: '▶',
        });
        this.menuTabChallenge.node.name = 'MenuTabChallenge';
        this.menuTabChallenge.onClick(() => this.selectMenuTab('challenge'));

        this.menuTabRank = new ButtonView(this.menuLayer, '排行榜', 260, 72, {
            fill: '#2A211D',
            textColor: '#B9A695',
            fontSize: 28,
            variant: 'tab',
            stroke: COLOR_CARD_BORDER,
            activeFill: '#3A2F29',
            activeTextColor: '#FFC94D',
            icon: '★',
        });
        this.menuTabRank.node.name = 'MenuTabRank';
        this.menuTabRank.onClick(() => this.selectMenuTab('rank'));

        this.buildChallengeContent();
        this.buildRankContent();

        const footer = createLabel(this.menuLayer, '限步模式只能比最优解多走 1 步 · 单局 10–30 秒', 20, hexColor(COLOR_TEXT_DIM));
        footer.node.name = 'Footer';

        this.layoutMenu();
    }

    /** 首页顶部的排名卡：显示我在全国榜的名次，点击进入完整榜单 */
    private buildRankCard(): void {
        const card = createPanel(this.menuLayer, 620, 116, 26, hexColor(COLOR_CARD), hexColor(COLOR_CARD_BORDER));
        card.name = 'RankCard';
        this.rankCard = card;
        card.on(Node.EventType.TOUCH_END, () => this.leaderboard.show(), this);

        const medal = createNode('Medal', card, 96, 96);
        const mg = medal.addComponent(Graphics);
        mg.fillColor = hexColor('#3A2F29');
        mg.circle(0, 0, 40);
        mg.fill();
        mg.lineWidth = 3;
        mg.strokeColor = hexColor(COLOR_PRIMARY);
        mg.circle(0, 0, 40);
        mg.stroke();
        medal.setPosition(-256, 0, 0);

        this.rankBadgeLabel = createLabel(medal, '--', 32, hexColor(COLOR_TEXT_DIM), { bold: true });
        this.rankTitleLabel = createLabel(card, '正在读取…', 27, hexColor(COLOR_TEXT), { bold: true, align: 'left', width: 360 });
        this.rankTitleLabel.node.setPosition(-10, 16, 0);
        this.rankSubLabel = createLabel(card, '', 21, hexColor(COLOR_TEXT_DIM), { align: 'left', width: 360 });
        this.rankSubLabel.node.setPosition(-10, -20, 0);

        const hint = createLabel(card, '查看 ›', 22, hexColor(COLOR_TEXT_DIM));
        hint.node.setPosition(252, 0, 0);
    }

    private buildChallengeContent(): void {
        const content = createNode('ChallengeContent', this.menuLayer, this.width, 760);
        this.challengeContent = content;

        const modeRow = createNode('ModeRow', content, this.width, 100);
        const classic = new ButtonView(modeRow, '基础翻转', 260, 72, {
            fill: '#332823',
            fontSize: 28,
            variant: 'tab',
            stroke: COLOR_CARD_BORDER,
            activeFill: COLOR_PRIMARY,
        });
        classic.onClick(() => {
            this.setMode('classic');
            this.flashTabs();
            this.refreshDiffRows();
            this.refreshHomeRank();
        });
        const limited = new ButtonView(modeRow, '限步挑战', 260, 72, {
            fill: '#332823',
            fontSize: 28,
            variant: 'tab',
            stroke: COLOR_CARD_BORDER,
            activeFill: '#4E9BC4',
        });
        limited.onClick(() => {
            this.setMode('limited');
            this.flashTabs();
            this.refreshDiffRows();
            this.refreshHomeRank();
        });
        classic.node.setPosition(-140, 0, 0);
        limited.node.setPosition(140, 0, 0);
        this.modeButtons = { classic, limited };

        for (const cfg of DIFFICULTIES) {
            const row = new DifficultyRow(content, cfg, () => {
                this.selectedDiff = cfg.key;
                this.refreshDiffRows();
                this.refreshHomeRank();
                this.callbacks?.onSelectDifficulty(cfg.key, this.mode);
            });
            this.diffRows.push(row);
        }
    }

    private buildRankContent(): void {
        const content = createNode('RankContent', this.menuLayer, this.width, 760);
        this.rankContent = content;

        const caption = createLabel(content, '', 20, hexColor(COLOR_TEXT_DIM));
        caption.node.name = 'RankCaption';

        this.homeStatusLabel = createLabel(content, '加载中…', 22, hexColor(COLOR_TEXT_DIM));
        for (let i = 0; i < 3; i++) {
            this.homeRows.push(new HomeRankRow(content));
        }

        this.fullBoardButton = new ButtonView(content, '查看完整排行榜', 420, 80, {
            fill: COLOR_PRIMARY,
            fontSize: 28,
            variant: 'gradient',
            shadow: true,
            icon: '★',
        });
        this.fullBoardButton.onClick(() => this.leaderboard.show());
    }

    /** 标题旁的迷你煎饼堆装饰 */
    private drawDecoStack(g: Graphics): void {
        const colors = ['#F7D08A', '#F29BA8', '#A5CE8E'];
        for (let i = 0; i < 3; i++) {
            const rx = 44 + i * 8;
            g.fillColor = hexColor(colors[i]);
            g.ellipse(0, -i * 15, rx, 10);
            g.fill();
            g.lineWidth = 2;
            g.strokeColor = hexColor('#2A1E1A', 150);
            g.ellipse(0, -i * 15, rx, 10);
            g.stroke();
        }
    }

    private layoutMenu(): void {
        const halfH = this.height / 2;

        this.menuLayer.getChildByName('Title')?.setPosition(0, halfH - 150, 0);
        this.menuLayer.getChildByName('Subtitle')?.setPosition(0, halfH - 220, 0);
        this.menuLayer.getChildByName('DecoStack')?.setPosition(246, halfH - 148, 0);
        this.menuLayer.getChildByName('Footer')?.setPosition(0, -halfH + 70, 0);

        this.rankCard.setPosition(0, halfH - 320, 0);
        this.menuTabChallenge.node.setPosition(-140, halfH - 438, 0);
        this.menuTabRank.node.setPosition(140, halfH - 438, 0);

        const modeRow = this.challengeContent.getChildByName('ModeRow');
        modeRow?.setPosition(0, halfH - 540, 0);
        for (let i = 0; i < this.diffRows.length; i++) {
            this.diffRows[i].node.setPosition(0, halfH - 650 - i * 134, 0);
        }

        this.rankContent.getChildByName('RankCaption')?.setPosition(0, halfH - 508, 0);
        for (let i = 0; i < this.homeRows.length; i++) {
            this.homeRows[i].node.setPosition(0, halfH - 556 - i * 84, 0);
        }
        this.homeStatusLabel.node.setPosition(0, halfH - 596, 0);
        this.fullBoardButton.node.setPosition(0, halfH - 830, 0);

        const bg = this.menuLayer.getChildByName('MenuBg');
        if (bg) {
            const g = bg.getComponent(Graphics);
            if (g) {
                g.clear();
                drawVerticalGradient(g, this.width + 200, this.height + 200, hexColor(COLOR_BG_TOP, 252), hexColor(COLOR_BG_BOTTOM, 252));
            }
        }
    }

    private flashTabs(): void {
        for (const key of ['classic', 'limited'] as const) {
            const button = this.modeButtons[key];
            Tween.stopAllByTarget(button.node);
            button.node.setScale(1, 1, 1);
            tween(button.node)
                .to(0.07, { scale: new Vec3(0.94, 0.94, 1) })
                .to(0.1, { scale: new Vec3(1, 1, 1) })
                .start();
        }
    }

    private selectMenuTab(tab: 'challenge' | 'rank'): void {
        this.menuTab = tab;
        this.menuTabChallenge.setActive(tab === 'challenge');
        this.menuTabRank.setActive(tab === 'rank');
        this.challengeContent.active = tab === 'challenge';
        this.rankContent.active = tab === 'rank';
        if (tab === 'rank') {
            this.refreshHomeRank();
        }
    }

    private refreshDiffRows(): void {
        for (let i = 0; i < this.diffRows.length; i++) {
            const cfg = DIFFICULTIES[i];
            const best = loadBest(cfg.key, this.mode);
            this.diffRows[i].refresh(best ? { stars: best.stars, steps: best.steps } : null);
        }
    }

    /** 拉取首页排名：全国步数榜前 3 与我的名次；失败时静默降级为“暂未上榜” */
    private async refreshHomeRank(): Promise<void> {
        const seq = ++this.homeSeq;
        this.rankTitleLabel.string = '正在读取…';
        this.rankSubLabel.string = '';
        this.rankBadgeLabel.string = '--';
        this.rankBadgeLabel.color = hexColor(COLOR_TEXT_DIM);
        this.homeStatusLabel.node.active = true;
        this.homeStatusLabel.string = '加载中…';
        for (const row of this.homeRows) {
            row.set(null, false);
        }

        const caption = this.rankContent.getChildByName('RankCaption');
        const captionLabel = caption?.getComponent(Label);
        if (captionLabel) {
            captionLabel.string = `全国 · ${getDifficulty(this.selectedDiff).name} · 步数优先`;
        }

        try {
            const result = await fetchBoard({
                scope: 'national',
                metric: 'steps',
                difficulty: this.selectedDiff,
                mode: this.mode,
                region: null,
                page: 0,
                pageSize: 3,
            });
            if (seq !== this.homeSeq) {
                return;
            }
            this.applyHomeRank(result.me, result.entries);
        } catch (e) {
            if (seq !== this.homeSeq) {
                return;
            }
            this.rankTitleLabel.string = '暂未上榜';
            this.rankSubLabel.string = '排行榜暂不可用';
            this.homeStatusLabel.node.active = true;
            this.homeStatusLabel.string = '榜单加载失败，稍后再试';
        }
    }

    private applyHomeRank(me: BoardRow | null, entries: BoardRow[]): void {
        if (me) {
            this.rankBadgeLabel.string = `${me.rank}`;
            this.rankBadgeLabel.color = hexColor(
                me.rank === 1 ? COLOR_STAR_ON : me.rank === 2 ? '#D8DEE9' : me.rank === 3 ? '#E0A06A' : COLOR_PRIMARY,
            );
            this.rankTitleLabel.string = `全国第 ${me.rank} 名`;
            this.rankSubLabel.string = `${me.steps} 步 · ${formatDuration(me.time_ms, 2)}`;
        } else {
            this.rankBadgeLabel.string = '--';
            this.rankBadgeLabel.color = hexColor(COLOR_TEXT_DIM);
            this.rankTitleLabel.string = '暂未上榜';
            this.rankSubLabel.string = '完成一局即可上榜';
        }

        if (entries.length === 0) {
            this.homeStatusLabel.node.active = true;
            this.homeStatusLabel.string = '还没有人上榜，来抢第一';
            return;
        }
        this.homeStatusLabel.node.active = false;
        for (let i = 0; i < this.homeRows.length; i++) {
            this.homeRows[i].set(i < entries.length ? entries[i] : null, i % 2 === 0);
        }
    }

    private buildWinPanel(): void {
        const dim = createNode('Dim', this.winLayer, 0, 0);
        const dimG = dim.addComponent(Graphics);
        dimG.fillColor = new Color(0, 0, 0, 170);
        dimG.rect(-2000, -2000, 4000, 4000);
        dimG.fill();

        const card = createPanel(this.winLayer, 580, 620, 32, hexColor('#312723'), hexColor(COLOR_CARD_BORDER));
        card.setPosition(0, 0, 0);
        this.winCard = card;

        this.winTitle = createLabel(card, '过关！', 54, hexColor(COLOR_TEXT), { bold: true });
        this.winTitle.node.setPosition(0, 240, 0);

        this.winStars = [];
        for (let i = 0; i < 3; i++) {
            const star = createLabel(card, '★', 76, hexColor(COLOR_STAR_OFF), { bold: true });
            star.node.setPosition(-110 + i * 110, 140, 0);
            this.winStars.push(star);
        }

        this.winDetail = createLabel(card, '', 28, hexColor(COLOR_TEXT));
        this.winDetail.node.setPosition(0, 34, 0);

        this.winRecord = createLabel(card, '', 24, hexColor(COLOR_STAR_ON));
        this.winRecord.node.setPosition(0, -14, 0);

        const next = new ButtonView(card, '再来一局', 460, 96, {
            fill: COLOR_PRIMARY,
            fontSize: 32,
            variant: 'gradient',
            shadow: true,
            icon: '▶',
        });
        next.onClick(() => this.callbacks?.onNextRound());
        next.node.setPosition(0, -130, 0);

        const home = new ButtonView(card, '返回选择', 460, 96, {
            fill: '#332823',
            fontSize: 32,
            variant: 'outline',
            stroke: COLOR_CARD_BORDER,
            icon: '‹',
        });
        home.onClick(() => this.callbacks?.onBackToMenu());
        home.node.setPosition(0, -246, 0);
    }

    private buildFailPanel(): void {
        const dim = createNode('Dim', this.failLayer, 0, 0);
        const dimG = dim.addComponent(Graphics);
        dimG.fillColor = new Color(0, 0, 0, 170);
        dimG.rect(-2000, -2000, 4000, 4000);
        dimG.fill();

        const card = createPanel(this.failLayer, 560, 460, 32, hexColor('#312723'), hexColor(COLOR_CARD_BORDER));
        card.setPosition(0, 0, 0);
        this.failCard = card;

        const title = createLabel(card, '步数用尽', 46, hexColor(COLOR_DANGER), { bold: true });
        title.node.setPosition(0, 176, 0);

        this.failDetail = createLabel(card, '', 24, hexColor(COLOR_TEXT_DIM));
        this.failDetail.node.setPosition(0, 104, 0);

        // 两个看广告的复活入口并排，主操作放上面一排
        const revive = new ButtonView(card, '看广告 +2 步', 236, 88, {
            fill: COLOR_PRIMARY,
            fontSize: 28,
            variant: 'gradient',
            shadow: true,
            icon: '▶',
        });
        revive.onClick(() => this.callbacks?.onReviveAd());
        revive.node.setPosition(-124, 18, 0);

        this.adUndoButton = new ButtonView(card, '看广告撤销', 236, 88, {
            fill: '#332823',
            fontSize: 28,
            variant: 'soft',
            stroke: '#4F7FB0',
            icon: '↺',
        });
        this.adUndoButton.onClick(() => this.callbacks?.onUndoAd());
        this.adUndoButton.node.setPosition(124, 18, 0);

        const retry = new ButtonView(card, '再试一次', 236, 88, {
            fill: '#332823',
            fontSize: 28,
            variant: 'soft',
            stroke: '#C08A4A',
            icon: '↻',
        });
        retry.onClick(() => this.callbacks?.onRetry());
        retry.node.setPosition(-124, -96, 0);

        const home = new ButtonView(card, '返回选择', 236, 88, {
            fill: '#332823',
            fontSize: 28,
            variant: 'outline',
            stroke: COLOR_CARD_BORDER,
            icon: '‹',
        });
        home.onClick(() => this.callbacks?.onBackToMenu());
        home.node.setPosition(124, -96, 0);
    }

    private buildToast(): void {
        this.toastLayer = createNode('Toast', this.root, this.width, this.height);
        this.toastPanel = createPanel(this.toastLayer, 460, 64, 32, hexColor('#3A2F29', 245), hexColor(COLOR_CARD_BORDER));
        this.toastPanel.setPosition(0, -this.height / 2 + 300, 0);
        this.toastLabel = createLabel(this.toastPanel, '', 24, hexColor(COLOR_TEXT));
        this.toastOpacity = this.toastPanel.addComponent(UIOpacity);
        this.toastLayer.active = false;
    }
}
