/**
 * 排行榜界面：全国 / 省 / 市 / 好友 四档榜单，统一按步数排名，步数相同再比用时。
 * 数据全部来自 LeaderboardService；定位失败时支持点击地区标签手选省份兜底。
 */

import { BlockInputEvents, Color, Graphics, Label, Node, UITransform } from 'cc';
import { DifficultyKey, GameMode } from '../core/PancakeGame';
import {
    BoardResult,
    BoardRow,
    BoardScope,
    fetchBoard,
    fetchFriendBoard,
    FriendBoardEntry,
    getRegion,
    hasApiBaseConfigured,
    refreshRegion,
    Region,
    resolveRegion,
    setManualRegion,
} from '../platform/LeaderboardService';
import {
    ButtonView,
    createLabel,
    createNode,
    createPanel,
    drawRoundRect,
    formatDuration,
    hexColor,
} from './UIFactory';

type PanelScope = BoardScope | 'friends';

const COLOR_TEXT = '#F6E9D8';
const COLOR_TEXT_DIM = '#B9A695';
const COLOR_PRIMARY = '#E0913F';
const COLOR_BORDER = '#4A3830';
const COLOR_CARD = '#2E2521';
const COLOR_GOLD = '#FFC94D';

/** 省级行政区全称，与高德逆地理返回的写法保持一致 */
const PROVINCES: string[] = [
    '北京市', '天津市', '河北省', '山西省', '内蒙古自治区', '辽宁省', '吉林省', '黑龙江省',
    '上海市', '江苏省', '浙江省', '安徽省', '福建省', '江西省', '山东省', '河南省',
    '湖北省', '湖南省', '广东省', '广西壮族自治区', '海南省', '重庆市', '四川省', '贵州省',
    '云南省', '西藏自治区', '陕西省', '甘肃省', '青海省', '宁夏回族自治区', '新疆维吾尔自治区',
    '香港特别行政区', '澳门特别行政区', '台湾省',
];

/** 与主菜单难度卡片的强调色保持一致 */
const DIFF_ACCENT: Record<DifficultyKey, string> = {
    easy: '#7ED0A0',
    normal: '#7FB6F0',
    hard: '#F0A85C',
    expert: '#E2707E',
};

/** 「江苏省」→「江苏」，「广西壮族自治区」→「广西」，用于列表里压缩宽度 */
function shortRegion(name: string): string {
    if (!name) {
        return '';
    }
    return name.replace(/(壮族自治区|回族自治区|维吾尔自治区|特别行政区|自治区|省|市)$/, '');
}

interface RowItem {
    rank: number;
    name: string;
    value: string;
    highlight: boolean;
}

/** 单行榜单条目：前三名有奖牌底色、圆形名次徽章，冠军额外加小皇冠 */
class BoardRowView {
    readonly node: Node;
    private readonly graphics: Graphics;
    private readonly rankLabel: Label;
    private readonly nameLabel: Label;
    private readonly valueLabel: Label;
    private width = 600;
    private height = 62;

    constructor(parent: Node) {
        this.node = createNode('Row', parent);
        this.graphics = this.node.addComponent(Graphics);
        this.rankLabel = createLabel(this.node, '', 28, hexColor(COLOR_TEXT), { bold: true, width: 64, align: 'center' });
        this.nameLabel = createLabel(this.node, '', 26, hexColor(COLOR_TEXT), { width: 300, align: 'left' });
        this.valueLabel = createLabel(this.node, '', 26, hexColor(COLOR_GOLD), { width: 180, align: 'right', bold: true });
        this.node.active = false;
    }

    layout(width: number, height: number): void {
        this.width = width;
        this.height = height;
        this.node.getComponent(UITransform)?.setContentSize(width, height);

        this.rankLabel.node.setPosition(-width / 2 + 40, 0, 0);
        const nameWidth = width - 280;
        this.nameLabel.node.getComponent(UITransform)?.setContentSize(nameWidth, 34);
        this.nameLabel.node.setPosition(-width / 2 + 70 + nameWidth / 2, 0, 0);
        this.valueLabel.node.setPosition(width / 2 - 105, 0, 0);
    }

    set(item: RowItem | null, even: boolean): void {
        if (!item) {
            this.node.active = false;
            return;
        }
        this.node.active = true;
        this.graphics.clear();

        const medal = item.rank >= 1 && item.rank <= 3;
        let fill = item.highlight ? '#4A3A2C' : even ? '#332823' : '#2A211D';
        if (medal) {
            fill = item.rank === 1 ? '#4A3A1E' : item.rank === 2 ? '#363C44' : '#433026';
        }
        drawRoundRect(this.graphics, this.width, this.height, 16, hexColor(fill));

        if (medal) {
            this.drawMedal(item.rank);
        }

        this.rankLabel.string = `${item.rank}`;
        if (medal) {
            this.rankLabel.color = hexColor(item.rank === 1 ? '#5A3A0A' : item.rank === 2 ? '#2A2E36' : '#4A2A12');
        } else {
            this.rankLabel.color = hexColor(item.highlight ? COLOR_GOLD : COLOR_TEXT_DIM);
        }
        this.nameLabel.string = item.name;
        this.nameLabel.color = hexColor(
            item.rank === 1 ? COLOR_GOLD : item.rank === 2 ? '#E6EBF2' : item.rank === 3 ? '#F0C39A' : COLOR_TEXT,
        );
        this.valueLabel.string = item.value;
    }

    /** 前三名的圆形奖牌；冠军头顶再加一顶小皇冠 */
    private drawMedal(rank: number): void {
        const g = this.graphics;
        const cx = -this.width / 2 + 40;
        const color = rank === 1 ? COLOR_GOLD : rank === 2 ? '#D8DEE9' : '#E0A06A';
        g.fillColor = hexColor(color);
        g.circle(cx, 0, 20);
        g.fill();
        g.lineWidth = 2;
        g.strokeColor = hexColor('#2A1E1A', 130);
        g.circle(cx, 0, 20);
        g.stroke();

        if (rank === 1) {
            g.fillColor = hexColor(COLOR_GOLD);
            g.moveTo(cx - 13, 18);
            g.lineTo(cx - 13, 28);
            g.lineTo(cx - 5, 23);
            g.lineTo(cx, 30);
            g.lineTo(cx + 5, 23);
            g.lineTo(cx + 13, 28);
            g.lineTo(cx + 13, 18);
            g.close();
            g.fill();
        }
    }
}

export class LeaderboardPanel {
    private readonly layer: Node;
    private readonly dim: Node;
    private card!: Node;
    private titleLabel!: Label;
    private closeButton!: ButtonView;
    private regionLabel!: Label;

    private readonly scopeButtons: Record<string, ButtonView> = {};
    private modeButton!: ButtonView;
    private readonly diffButtons: Record<string, ButtonView> = {};

    private listRoot!: Node;
    private readonly rows: BoardRowView[] = [];
    private statusLabel!: Label;
    private prevButton!: ButtonView;
    private nextButton!: ButtonView;
    private pageLabel!: Label;
    private meLabel!: Label;

    private picker: Node | null = null;

    private width = 720;
    private height = 1280;
    private cardW = 680;
    private cardH = 1060;

    private pageSize = 6;
    private page = 0;
    private total = 0;
    private scope: PanelScope = 'national';
    private mode: GameMode = 'classic';
    private diff: DifficultyKey = 'easy';
    private region: Region | null = null;
    private requestSeq = 0;
    private visible = false;

    constructor(root: Node, width: number, height: number) {
        this.width = width;
        this.height = height;

        this.layer = createNode('Leaderboard', root, width, height);
        this.layer.addComponent(BlockInputEvents);

        this.dim = createNode('Dim', this.layer, 0, 0);
        const dimG = this.dim.addComponent(Graphics);
        dimG.fillColor = new Color(0, 0, 0, 185);
        dimG.rect(-2000, -2000, 4000, 4000);
        dimG.fill();

        this.build();
        this.layout();
        this.layer.active = false;
    }

    // ------------------------------------------------------------ 显隐

    show(): void {
        this.visible = true;
        this.layer.active = true;
        this.page = 0;
        this.region = getRegion();
        this.updateRegionLabel();
        this.refresh();

        if (!this.region) {
            resolveRegion().then((region) => {
                if (!this.visible) {
                    return;
                }
                this.region = region;
                this.updateRegionLabel();
                if (region) {
                    this.refresh();
                }
            });
        }
    }

    hide(): void {
        this.visible = false;
        this.layer.active = false;
        this.requestSeq += 1;
        this.closePicker();
    }

    relayout(width: number, height: number): void {
        this.width = width;
        this.height = height;
        this.layer.getComponent(UITransform)?.setContentSize(width, height);
        this.closePicker();
        this.layout();
    }

    // ------------------------------------------------------------ 构建

    private build(): void {
        this.card = createPanel(this.layer, this.cardW, this.cardH, 32, hexColor(COLOR_CARD), hexColor(COLOR_BORDER));

        this.titleLabel = createLabel(this.card, '排行榜', 46, hexColor(COLOR_TEXT), { bold: true });
        this.titleLabel.node.setPosition(0, 0, 0);

        this.closeButton = new ButtonView(this.card, '关闭', 110, 56, {
            fill: '#332823',
            fontSize: 22,
            variant: 'outline',
            stroke: '#6B5E57',
            icon: '×',
        });
        this.closeButton.onClick(() => this.hide());

        this.regionLabel = createLabel(this.card, '', 24, hexColor(COLOR_TEXT_DIM), { width: this.cardW - 120 });
        this.regionLabel.node.on(Node.EventType.TOUCH_END, () => this.openRegionPicker(), this);

        // 榜单范围
        const scopes: { key: PanelScope; label: string }[] = [
            { key: 'national', label: '全国' },
            { key: 'province', label: '省榜' },
            { key: 'city', label: '市榜' },
            { key: 'friends', label: '好友' },
        ];
        for (const item of scopes) {
            const button = new ButtonView(this.card, item.label, 146, 64, {
                fill: '#2A211D',
                fontSize: 26,
                variant: 'tab',
                stroke: COLOR_BORDER,
                activeFill: COLOR_PRIMARY,
            });
            button.onClick(() => this.pickScope(item.key));
            this.scopeButtons[item.key] = button;
        }

        // 模式切换：与难度文字页签同一行
        this.modeButton = new ButtonView(this.card, '基础模式', 144, 46, {
            fill: '#2A211D',
            fontSize: 22,
            variant: 'soft',
            stroke: '#4E9BC4',
            textColor: '#9CC7E0',
            radius: 12,
        });
        this.modeButton.onClick(() => this.pickMode(this.mode === 'classic' ? 'limited' : 'classic'));

        // 难度：纯文字页签，选中后文字变为对应难度色
        const diffs: { key: DifficultyKey; label: string }[] = [
            { key: 'easy', label: '入门' },
            { key: 'normal', label: '普通' },
            { key: 'hard', label: '困难' },
            { key: 'expert', label: '专家' },
        ];
        for (const item of diffs) {
            const button = new ButtonView(this.card, item.label, 106, 46, {
                fill: DIFF_ACCENT[item.key],
                textColor: COLOR_TEXT_DIM,
                activeTextColor: DIFF_ACCENT[item.key],
                fontSize: 24,
                variant: 'text',
                radius: 12,
            });
            button.onClick(() => this.pickDifficulty(item.key));
            this.diffButtons[item.key] = button;
        }

        this.listRoot = createNode('List', this.card);

        this.statusLabel = createLabel(this.card, '', 26, hexColor(COLOR_TEXT_DIM), { width: this.cardW - 80 });
        this.statusLabel.node.active = false;

        this.prevButton = new ButtonView(this.card, '上一页', 150, 56, {
            fill: '#2A211D',
            fontSize: 24,
            variant: 'outline',
            stroke: '#5A4A40',
            textColor: '#C9B8A8',
            icon: '‹',
        });
        this.prevButton.onClick(() => this.turnPage(-1));
        this.nextButton = new ButtonView(this.card, '下一页', 150, 56, {
            fill: '#2A211D',
            fontSize: 24,
            variant: 'outline',
            stroke: '#5A4A40',
            textColor: '#C9B8A8',
            icon: '›',
        });
        this.nextButton.onClick(() => this.turnPage(1));
        this.pageLabel = createLabel(this.card, '1/1', 26, hexColor(COLOR_TEXT_DIM), { width: 120 });

        this.meLabel = createLabel(this.card, '', 24, hexColor(COLOR_GOLD), { width: this.cardW - 100 });

        this.styleTabs();
        this.updateRegionLabel();
    }

    private layout(): void {
        this.cardW = Math.min(this.width - 32, 680);
        this.cardH = Math.min(this.height - 64, 1060);
        const cardW = this.cardW;
        const cardH = this.cardH;
        const top = cardH / 2;

        this.dim.setPosition(0, 0, 0);
        this.card.setPosition(0, 0, 0);
        this.card.getComponent(UITransform)?.setContentSize(cardW, cardH);
        const cardG = this.card.getComponent(Graphics);
        if (cardG) {
            cardG.clear();
            drawRoundRect(cardG, cardW, cardH, 32, hexColor(COLOR_CARD), hexColor(COLOR_BORDER));
        }

        this.titleLabel.node.setPosition(0, top - 58, 0);
        this.closeButton.node.setPosition(cardW / 2 - 70, top - 56, 0);
        this.regionLabel.node.getComponent(UITransform)?.setContentSize(cardW - 120, 34);
        this.regionLabel.node.setPosition(0, top - 114, 0);

        // 范围 tab：固定宽度排一行（设计分辨率 720，卡片 680 内可放下）
        const innerW = cardW - 40;
        const scopeW = 146;
        const scopeGap = 8;
        const scopeRowW = scopeW * 4 + scopeGap * 3;
        const scopeY = top - 176;
        const scopeKeys: PanelScope[] = ['national', 'province', 'city', 'friends'];
        for (let i = 0; i < scopeKeys.length; i++) {
            const button = this.scopeButtons[scopeKeys[i]];
            button.node.setPosition(-scopeRowW / 2 + scopeW / 2 + i * (scopeW + scopeGap), scopeY, 0);
        }

        // 难度文字页签 + 模式切换同一行
        const diffY = top - 250;
        const diffGap = 10;
        const diffW = 106;
        const modeW = 144;
        const diffRowW = diffW * 4 + diffGap * 3;
        const totalW = diffRowW + 12 + modeW;
        const startX = -totalW / 2;
        const diffKeys: DifficultyKey[] = ['easy', 'normal', 'hard', 'expert'];
        for (let i = 0; i < diffKeys.length; i++) {
            const button = this.diffButtons[diffKeys[i]];
            button.node.setPosition(startX + diffW / 2 + i * (diffW + diffGap), diffY, 0);
        }
        this.modeButton.node.setPosition(startX + diffRowW + 12 + modeW / 2, diffY, 0);

        // 列表区域
        const listTop = top - 300;
        const pagerY = -cardH / 2 + 168;
        const listBottom = pagerY + 52;
        const rowH = 62;
        const rowGap = 8;
        const available = listTop - listBottom - 12;
        const pageSize = Math.max(4, Math.min(8, Math.floor((available + rowGap) / (rowH + rowGap))));
        if (pageSize !== this.pageSize) {
            this.pageSize = pageSize;
            this.page = 0;
        }

        this.listRoot.getComponent(UITransform)?.setContentSize(innerW, listTop - listBottom);
        this.listRoot.setPosition(0, (listTop + listBottom) / 2, 0);

        while (this.rows.length < pageSize) {
            this.rows.push(new BoardRowView(this.listRoot));
        }
        for (let i = 0; i < this.rows.length; i++) {
            const row = this.rows[i];
            row.layout(innerW, rowH);
            row.node.setPosition(0, listTop - rowH / 2 - i * (rowH + rowGap) - (listTop + listBottom) / 2, 0);
            if (i >= pageSize) {
                row.set(null, false);
            }
        }

        this.statusLabel.node.getComponent(UITransform)?.setContentSize(cardW - 80, 200);
        this.statusLabel.node.setPosition(0, (listTop + listBottom) / 2, 0);

        this.prevButton.node.setPosition(-140, pagerY, 0);
        this.pageLabel.node.setPosition(0, pagerY, 0);
        this.nextButton.node.setPosition(140, pagerY, 0);

        this.meLabel.node.getComponent(UITransform)?.setContentSize(cardW - 100, 34);
        this.meLabel.node.setPosition(0, -cardH / 2 + 96, 0);
    }

    private styleTabs(): void {
        for (const key of Object.keys(this.scopeButtons)) {
            this.scopeButtons[key].setActive(key === this.scope);
        }
        this.modeButton.setText(this.mode === 'classic' ? '基础模式' : '限步模式');
        for (const key of Object.keys(this.diffButtons)) {
            this.diffButtons[key].setActive(key === this.diff);
        }
    }

    private updateRegionLabel(): void {
        if (this.scope === 'province') {
            const text = this.region && this.region.province ? this.region.province : '未设置地区';
            this.regionLabel.string = `地区：${text} · 点此更改`;
        } else if (this.scope === 'city') {
            const text = this.region && this.region.city
                ? `${shortRegion(this.region.province)} · ${this.region.city}`
                : '未获取到城市';
            this.regionLabel.string = `地区：${text} · 点此更改`;
        } else if (this.scope === 'friends') {
            this.regionLabel.string = '和好友比拼，看看谁更会翻';
        } else {
            this.regionLabel.string = '全国玩家同场竞技';
        }
    }

    // ------------------------------------------------------------ 交互

    private pickScope(scope: PanelScope): void {
        if (this.scope === scope) {
            return;
        }
        this.scope = scope;
        this.page = 0;
        this.styleTabs();
        this.updateRegionLabel();
        this.refresh();
    }

    private pickMode(mode: GameMode): void {
        if (this.mode === mode) {
            return;
        }
        this.mode = mode;
        this.page = 0;
        this.styleTabs();
        this.refresh();
    }

    private pickDifficulty(diff: DifficultyKey): void {
        if (this.diff === diff) {
            return;
        }
        this.diff = diff;
        this.page = 0;
        this.styleTabs();
        this.refresh();
    }

    private turnPage(delta: number): void {
        const pages = Math.max(1, Math.ceil(this.total / this.pageSize));
        const next = this.page + delta;
        if (next < 0 || next >= pages) {
            return;
        }
        this.page = next;
        this.refresh();
    }

    // ------------------------------------------------------------ 数据

    private async refresh(): Promise<void> {
        if (!this.visible) {
            return;
        }
        if (this.scope === 'province' && (!this.region || !this.region.province)) {
            this.showStatus('选择地区后即可查看省榜\n点击上方地区可手动选择');
            this.meLabel.string = '';
            return;
        }
        if (this.scope === 'city' && (!this.region || !this.region.city)) {
            this.showStatus('未获取到城市\n请允许定位授权，或点上方地区手选省份');
            this.meLabel.string = '';
            return;
        }

        const seq = ++this.requestSeq;
        this.showStatus('加载中…');
        this.meLabel.string = '';

        try {
            if (this.scope === 'friends') {
                const friend = await fetchFriendBoard(this.diff, this.mode, 'steps');
                if (seq !== this.requestSeq) {
                    return;
                }
                if (!friend.available) {
                    this.showStatus(friend.message || '好友榜暂不可用');
                    return;
                }
                this.total = friend.entries.length;
                if (this.total === 0) {
                    this.showStatus('还没有好友上榜\n把游戏分享给好友一起挑战吧');
                    return;
                }
                const start = this.page * this.pageSize;
                const pageEntries = friend.entries.slice(start, start + this.pageSize);
                this.renderList(pageEntries.map((entry) => this.friendRowItem(entry)));
                this.setPagerVisible(true);
                this.updatePager();
                const me = friend.entries.filter((entry) => entry.isMe)[0];
                this.meLabel.string = me ? `我的排名：第 ${me.rank} 名 · ${this.metricValue(me.steps, me.timeMs)}` : '我的排名：暂未上榜';
                return;
            }

            const result = await fetchBoard({
                scope: this.scope,
                metric: 'steps',
                difficulty: this.diff,
                mode: this.mode,
                region: this.region,
                page: this.page,
                pageSize: this.pageSize,
            });
            if (seq !== this.requestSeq) {
                return;
            }
            this.renderBoard(result);
        } catch (e) {
            if (seq !== this.requestSeq) {
                return;
            }
            this.showStatus(
                hasApiBaseConfigured()
                    ? '加载失败，请检查网络后重试'
                    : '未配置排行榜服务地址\n部署后修改 LeaderboardService 里的 DEFAULT_BASE_URL',
            );
        }
    }

    private renderBoard(result: BoardResult): void {
        this.total = result.total;
        if (result.total === 0) {
            this.showStatus('还没有人上榜\n快来完成一局，抢占第一名');
        } else {
            this.renderList(result.entries.map((row) => this.boardRowItem(row)));
            this.setPagerVisible(true);
            this.updatePager();
        }

        if (result.me) {
            this.meLabel.string = `我的排名：第 ${result.me.rank} 名 · ${this.metricValue(result.me.steps, result.me.time_ms)}`;
        } else {
            this.meLabel.string = '我的排名：暂未上榜';
        }
    }

    private boardRowItem(row: BoardRow): RowItem {
        let name = row.nickname || '匿名玩家';
        if (this.scope === 'national') {
            const region = shortRegion(row.city || row.province);
            if (region) {
                name += ` · ${region}`;
            }
        }
        return { rank: row.rank, name, value: this.metricValue(row.steps, row.time_ms), highlight: false };
    }

    private friendRowItem(entry: FriendBoardEntry): RowItem {
        return {
            rank: entry.rank,
            name: entry.nickname || '好友',
            value: this.metricValue(entry.steps, entry.timeMs),
            highlight: entry.isMe,
        };
    }

    /** 步数是排名基础，用时只用于同步数时区分先后，展示时两者都给 */
    private metricValue(steps: number, timeMs: number): string {
        return `${steps} 步 · ${formatDuration(timeMs, 2)}`;
    }

    private renderList(items: RowItem[]): void {
        this.statusLabel.node.active = false;
        for (let i = 0; i < this.rows.length; i++) {
            this.rows[i].set(i < items.length ? items[i] : null, i % 2 === 0);
        }
    }

    private showStatus(text: string): void {
        this.statusLabel.node.active = true;
        this.statusLabel.string = text;
        for (const row of this.rows) {
            row.set(null, false);
        }
        this.setPagerVisible(false);
        this.total = 0;
    }

    private setPagerVisible(visible: boolean): void {
        this.prevButton.node.active = visible;
        this.nextButton.node.active = visible;
        this.pageLabel.node.active = visible;
    }

    private updatePager(): void {
        const pages = Math.max(1, Math.ceil(this.total / this.pageSize));
        this.pageLabel.string = `${this.page + 1}/${pages}`;
        this.prevButton.setEnabled(this.page > 0);
        this.nextButton.setEnabled(this.page < pages - 1);
    }

    // ------------------------------------------------------------ 地区手选

    private closePicker(): void {
        if (this.picker) {
            this.picker.destroy();
            this.picker = null;
        }
    }

    private openRegionPicker(): void {
        if (this.picker) {
            return;
        }
        const overlay = createNode('RegionPicker', this.layer, this.width, this.height);
        overlay.addComponent(BlockInputEvents);
        const bg = overlay.addComponent(Graphics);
        bg.fillColor = new Color(0, 0, 0, 150);
        bg.rect(-2000, -2000, 4000, 4000);
        bg.fill();
        this.picker = overlay;

        const cardW = Math.min(this.width - 60, 620);
        const cardH = Math.min(this.height - 120, 760);
        const card = createPanel(overlay, cardW, cardH, 28, hexColor('#312723'), hexColor(COLOR_BORDER));

        const title = createLabel(card, '选择地区', 40, hexColor(COLOR_TEXT), { bold: true });
        title.node.setPosition(0, cardH / 2 - 52, 0);

        const close = new ButtonView(card, '关闭', 100, 52, {
            fill: '#332823',
            fontSize: 22,
            variant: 'outline',
            stroke: '#6B5E57',
            icon: '×',
        });
        close.node.setPosition(cardW / 2 - 66, cardH / 2 - 52, 0);
        close.onClick(() => this.closePicker());

        const pageSize = 12;
        const pages = Math.ceil(PROVINCES.length / pageSize);
        let page = 0;

        const pageLabel = createLabel(card, '', 24, hexColor(COLOR_TEXT_DIM), { width: 120 });
        const pagerY = -cardH / 2 + 150;
        pageLabel.node.setPosition(0, pagerY, 0);

        const prev = new ButtonView(card, '上一页', 140, 52, {
            fill: '#2A211D',
            fontSize: 22,
            variant: 'outline',
            stroke: '#5A4A40',
            textColor: '#C9B8A8',
            icon: '‹',
        });
        prev.node.setPosition(-120, pagerY, 0);
        const next = new ButtonView(card, '下一页', 140, 52, {
            fill: '#2A211D',
            fontSize: 22,
            variant: 'outline',
            stroke: '#5A4A40',
            textColor: '#C9B8A8',
            icon: '›',
        });
        next.node.setPosition(120, pagerY, 0);

        const locate = new ButtonView(card, '重新定位', 240, 54, {
            fill: '#332823',
            fontSize: 22,
            variant: 'soft',
            stroke: '#6B8FA8',
        });
        locate.node.setPosition(0, -cardH / 2 + 76, 0);
        locate.onClick(() => {
            locate.setText('定位中…');
            refreshRegion().then((region) => {
                if (!this.picker) {
                    return;
                }
                if (region && region.province) {
                    this.region = region;
                    this.updateRegionLabel();
                    this.closePicker();
                    this.page = 0;
                    this.refresh();
                } else {
                    locate.setText('定位失败，请手选');
                }
            });
        });

        const gridTop = cardH / 2 - 110;
        const cellW = Math.min(250, (cardW - 90) / 2);
        const cellH = 54;
        const gapX = 16;
        const gapY = 14;
        const buttons: ButtonView[] = [];
        for (let i = 0; i < pageSize; i++) {
            const button = new ButtonView(card, '', cellW, cellH, {
                fill: '#3A2F29',
                fontSize: 22,
                variant: 'soft',
                stroke: '#4A3830',
                radius: 14,
            });
            const col = i % 2;
            const row = Math.floor(i / 2);
            button.node.setPosition(-cellW / 2 - gapX / 2 + col * (cellW + gapX), gridTop - cellH / 2 - row * (cellH + gapY), 0);
            button.node.active = false;
            buttons.push(button);
        }

        const renderPage = () => {
            const start = page * pageSize;
            for (let i = 0; i < buttons.length; i++) {
                const index = start + i;
                const button = buttons[i];
                if (index >= PROVINCES.length) {
                    button.node.active = false;
                    continue;
                }
                button.node.active = true;
                button.setText(shortRegion(PROVINCES[index]));
                button.onClick(() => {
                    setManualRegion(PROVINCES[index]);
                    this.region = getRegion();
                    this.updateRegionLabel();
                    this.closePicker();
                    this.page = 0;
                    this.refresh();
                });
            }
            pageLabel.string = `${page + 1}/${pages}`;
            prev.setEnabled(page > 0);
            next.setEnabled(page < pages - 1);
        };

        prev.onClick(() => {
            if (page > 0) {
                page -= 1;
                renderPage();
            }
        });
        next.onClick(() => {
            if (page < pages - 1) {
                page += 1;
                renderPage();
            }
        });
        renderPage();
    }
}
