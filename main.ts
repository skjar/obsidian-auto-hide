import { App, Plugin, PluginSettingTab, Setting, WorkspaceSidedock, ButtonComponent, TFile, addIcon } from 'obsidian';

type SidebarSplit = WorkspaceSidedock & { containerEl?: HTMLElement };

interface AutoHideSettings {
	expandSidebar_onClickRibbon: boolean;
	expandSidebar_onClickNoteTitle: boolean;
	expandSidebar_onHoverSidebarIcon: boolean;
	hoverSidebarIconDelay: number;
	expandSidebar_onClickLeftEdge: boolean;
	leftEdgeClickDistance: number;
	expandSidebar_onClickRightEdge: boolean;
	rightEdgeClickDistance: number;
	ignoreEdgeClickInExcalidraw: boolean;
	lockSidebar: boolean;
	lockSidebar_onDoubleClick: boolean;
	leftPinActive: boolean;
	rightPinActive: boolean;
}

// A press-release pair that travels further than this is treated as a text-selection drag,
// not as a click. Small enough to keep real clicks working, large enough to survive jitter.
const DRAG_MOVE_THRESHOLD_PX = 5;

const DEFAULT_SETTINGS: AutoHideSettings = {
	expandSidebar_onClickRibbon: false,
	expandSidebar_onClickNoteTitle: false,
	expandSidebar_onHoverSidebarIcon: false,
	hoverSidebarIconDelay: 150,
	expandSidebar_onClickLeftEdge: false,
	leftEdgeClickDistance: 50,
	expandSidebar_onClickRightEdge: false,
	rightEdgeClickDistance: 50,
	ignoreEdgeClickInExcalidraw: false,
	lockSidebar: false,
	lockSidebar_onDoubleClick: false,
	leftPinActive: false,
	rightPinActive: false
}

type UiLanguage = 'en' | 'zh';

const EN_STRINGS = {
	settingsHeading: 'Settings for Auto Hide plugin.',
	expandOnRibbonName: 'Expand the sidebar with a ribbon',
	expandOnRibbonDesc: 'Click on the blank area of ribbon to expand the sidebar.',
	expandOnNoteTitleName: 'Expand the sidebar with a note title',
	expandOnNoteTitleDesc: 'Click on the note title to expand the left sidebar.',
	expandOnHoverToggleName: 'Expand the sidebar by hovering the toggle icon',
	expandOnHoverToggleDesc: 'Hover over the left or right sidebar toggle icon to expand that sidebar.',
	hoverToggleDelayName: 'Sidebar icon hover delay (ms)',
	hoverToggleDelayDesc: 'How long the pointer has to rest on the sidebar toggle icon before the sidebar expands, in milliseconds. 0 expands as soon as the pointer touches it.',
	expandOnLeftEdgeName: 'Expand the left sidebar with a click near the left edge',
	expandOnLeftEdgeDesc: 'Click in the note area close to the left edge to expand the left sidebar.',
	leftEdgeDistanceName: 'Left-edge click distance (px)',
	leftEdgeDistanceDesc: 'Maximum distance from the left edge of the editor area, in pixels.',
	expandOnRightEdgeName: 'Expand the right sidebar with a click near the right edge',
	expandOnRightEdgeDesc: 'Click in the note area close to the right edge to expand the right sidebar.',
	rightEdgeDistanceName: 'Right-edge click distance (px)',
	rightEdgeDistanceDesc: 'Maximum distance from the right edge of the editor area, in pixels.',
	ignoreEdgeInExcalidrawName: 'Ignore edge clicks in Excalidraw',
	ignoreEdgeInExcalidrawDesc: 'Clicking near the left or right edge of the editor in an Excalidraw drawing does not expand the sidebar. Other ways to expand and click-to-collapse keep working.',
	experimentalHeading: 'EXPERIMENTAL!',
	lockSidebarName: 'Lock sidebar collapse',
	lockSidebarDesc: 'Add a pin that can temporarily lock the sidebar collapse.',
	lockDoubleClickName: 'Lock sidebar with a double-click',
	lockDoubleClickDesc: 'Double-click inside a sidebar to temporarily lock the sidebar collapse. Double-click again to unlock it.',
};

type StringKey = keyof typeof EN_STRINGS;

const ZH_STRINGS: Record<StringKey, string> = {
	settingsHeading: 'Auto Hide 插件设置',
	expandOnRibbonName: '点击 ribbon 空白区域展开侧边栏',
	expandOnRibbonDesc: '点击 ribbon 的空白区域来展开侧边栏。',
	expandOnNoteTitleName: '点击笔记标题展开侧边栏',
	expandOnNoteTitleDesc: '点击笔记标题来展开左侧边栏。',
	expandOnHoverToggleName: '悬停侧边栏开关图标展开侧边栏',
	expandOnHoverToggleDesc: '鼠标停在左侧或右侧边栏的开关图标上，即展开该侧边栏。',
	hoverToggleDelayName: '侧边栏图标悬停延迟（毫秒）',
	hoverToggleDelayDesc: '鼠标需要在侧边栏开关图标上停留多久才展开，单位毫秒。0 表示一碰到就展开。',
	expandOnLeftEdgeName: '点击左侧边缘附近展开左侧边栏',
	expandOnLeftEdgeDesc: '在笔记区域靠近左边缘处点击，展开左侧边栏。',
	leftEdgeDistanceName: '左侧边缘点击距离（像素）',
	leftEdgeDistanceDesc: '距编辑区左边缘的最大距离，单位像素。',
	expandOnRightEdgeName: '点击右侧边缘附近展开右侧边栏',
	expandOnRightEdgeDesc: '在笔记区域靠近右边缘处点击，展开右侧边栏。',
	rightEdgeDistanceName: '右侧边缘点击距离（像素）',
	rightEdgeDistanceDesc: '距编辑区右边缘的最大距离，单位像素。',
	ignoreEdgeInExcalidrawName: '在 Excalidraw 中忽略边缘点击',
	ignoreEdgeInExcalidrawDesc: '在 Excalidraw 绘图页面点击编辑区左右边缘时，不再展开侧边栏；其他展开方式与点击正文收起不受影响。',
	experimentalHeading: '实验性功能！',
	lockSidebarName: '锁定侧边栏收起',
	lockSidebarDesc: '添加一个图钉，可临时锁定侧边栏的收起状态。',
	lockDoubleClickName: '双击锁定侧边栏',
	lockDoubleClickDesc: '在侧边栏内双击可临时锁定其收起状态，再次双击解锁。',
};

const STRINGS: Record<UiLanguage, Record<StringKey, string>> = {
	en: EN_STRINGS,
	zh: ZH_STRINGS,
};

// Follow Obsidian's own interface language: Chinese if it starts with "zh".
function detectLanguage(): UiLanguage {
	try {
		const stored = window.localStorage.getItem('language');
		if (stored) return /^zh/i.test(stored) ? 'zh' : 'en';
	} catch (e) {
		/* no localStorage */
	}
	try {
		const moment = (window as unknown as { moment?: { locale?: () => string } }).moment;
		if (moment && typeof moment.locale === 'function' && /^zh/i.test(moment.locale())) return 'zh';
	} catch (e) {
		/* no moment */
	}
	try {
		if (/^zh/i.test(navigator.language || '')) return 'zh';
	} catch (e) {
		/* no navigator */
	}
	return 'en';
}

export default class AutoHidePlugin extends Plugin {
	settings: AutoHideSettings;
	leftSplit: WorkspaceSidedock;
	rightSplit: WorkspaceSidedock;
	rootSplitEl: HTMLElement;
	leftRibbonEl: HTMLElement;
	rightRibbonEl: HTMLElement;
	leftPinButton: ButtonComponent | null = null;
	rightPinButton: ButtonComponent | null = null;
	hoverToggleTimer: number | null = null;
	hoverToggle: HTMLElement | null = null;

	async onload() {
		await this.loadSettings();

		this.addSettingTab(new AutoHideSettingTab(this.app, this));

		addIcon("oah-pin", `<g transform="matrix(.87777 .88112 -.87777 .88112 43.03 -31.116)" style="fill:none"><g transform="translate(3.0597 -.53266)" stroke="currentColor" stroke-linejoin="round" stroke-width="3" style="fill:none"><path d="m27.884 53.709c-2.1049-8.9245 4.547-11.436 9.5283-14.888l1.5881-23.821c-7.9403-1.4888-7.9403-2.3554-7.9403-8.9328h31.761c0 6.5774 0 7.444-7.9403 8.9328l1.5881 23.821c4.9814 3.4517 11.633 5.9636 9.5283 14.888l-19.057 1.4e-5z" style="fill:none"/><path d="m43.764 53.709v33.349l3.1761 7.9403 3.1761-7.9403v-33.349" style="fill:none"/></g></g>`);
		addIcon("oah-filled-pin", `<g transform="matrix(.87777 .88112 -.87777 .88112 43.03 -31.116)"><g transform="translate(3.0597 -.53266)" stroke="currentColor" fill="currentColor" stroke-linejoin="round" stroke-width="3"><path d="m27.884 53.709c-2.1049-8.9245 4.547-11.436 9.5283-14.888l1.5881-23.821c-7.9403-1.4888-7.9403-2.3554-7.9403-8.9328h31.761c0 6.5774 0 7.444-7.9403 8.9328l1.5881 23.821c4.9814 3.4517 11.633 5.9636 9.5283 14.888l-19.057 1.4e-5z"/><path d="m43.764 53.709v33.349l3.1761 7.9403 3.1761-7.9403v-33.349"/></g></g>`);

		this.app.workspace.onLayoutReady(() => {
			this.init();
			this.registerEvents();
			this.togglePins();
		});
		// Reassigned when workspace is switched
		this.app.workspace.on("layout-change", () => {
			this.init();
			this.togglePins();
			if (this.settings.leftPinActive) {
				this.leftSplit.expand();
			}
			if (this.settings.rightPinActive) {
				this.rightSplit.expand();
			}
		});
	}

	onunload() {
		this.cancelToggleHover();
		this.removePins();
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	init() {
		this.leftSplit = this.app.workspace.leftSplit;
		this.rightSplit = this.app.workspace.rightSplit;
		this.rootSplitEl = (this.app.workspace.rootSplit as any).containerEl;
		this.leftRibbonEl = (this.app.workspace.leftRibbon as any).containerEl;
		this.rightRibbonEl = (this.app.workspace.rightRibbon as any).containerEl;
	}

	registerEvents() {
		const handleEdgeClick = this.createEdgeClickHandler();

		// Use workspace.containerEl instead of rootSplitEl to avoid removing EventListener when switching workspace
		this.registerDomEvent(this.app.workspace.containerEl, 'click', (evt: any) => {
			// focus to rootSplitEl
			if (!this.rootSplitEl.contains(evt.target)) {
				return;
			}
			// prevents unexpected behavior when clicking on the expand button
			if(evt.target.closest(".workspace-tab-header-container") !== null) {
				return;
			}
			// prevents unexpected behavior when clicking on the tag
			if (evt.target.classList.contains("cm-hashtag") || evt.target.classList.contains("tag")) {
				return;
			}
			// prevents unexpected behavior when clicking on the tag in the yaml front matter
			if (evt.target.closest(".multi-select-pill-content") !== null) {
				return;
			}
			// prevents unexpected behavior with other plugins
			const preventsClassList: string[] = ["snw-reference"];
			if (preventsClassList.some(e=>evt.target.classList.contains(e))) {
				return;
			}
			// prevents collapsing when clicking on the breadcrumb
			if (evt.target.classList.contains("view-header-breadcrumb")) {
				return;
			}

			// Click near the left / right edge of the editor area to expand the corresponding sidebar (Optional).
			// Must be handled before the collapse logic below: otherwise a click inside the edge zone first
			// collapses the sidebar and then re-expands it, causing a collapse-then-expand flicker.
			// When the sidebar is already expanded this returns false and the collapse logic still runs.
			if (handleEdgeClick(evt)) {
				return;
			}

			// Click on the note title to expand the left sidebar (Optional).
			if (evt.target.classList.contains("view-header-title") && this.settings.expandSidebar_onClickNoteTitle) {
				if (this.leftSplit.collapsed == true) this.leftSplit.expand();
				return;
			}

			// // Click on the rootSplit() to collapse both sidebars.
			if (!this.settings.leftPinActive) {
				this.leftSplit.collapse();
			}
			if (!this.settings.rightPinActive) {
				this.rightSplit.collapse();
			}
		});

		// Click on the blank area of leftRibbonEl to expand the left sidebar (Optional).
		this.registerDomEvent(this.leftRibbonEl, 'click', (evt: MouseEvent) => {
			if (this.settings.expandSidebar_onClickRibbon) {
				if (evt.target == this.leftRibbonEl) {
					if (this.leftSplit.collapsed == true) this.leftSplit.expand();
				}
			}
		});

		// Click on the blank area of rightRibbonEl to expand the right sidebar (Optional).
		this.registerDomEvent(this.rightRibbonEl, 'click', (evt: MouseEvent) => {
			if (this.settings.expandSidebar_onClickRibbon) {
				if (evt.target == this.rightRibbonEl) {
					if (this.rightSplit.collapsed == true) this.rightSplit.expand();
				}
			}
		});

		this.registerDomEvent(this.app.workspace.containerEl, 'dblclick', async ({ target }) => {
			if (!this.settings.lockSidebar_onDoubleClick || !(target instanceof Node)) {
				return;
			}

			const sidebars: SidebarSplit[] = [this.leftSplit, this.rightSplit];
			const sidebar = sidebars.find(split => split.containerEl?.contains(target));
			if (!sidebar) {
				return;
			}

			const key = sidebar === this.leftSplit ? 'leftPinActive' : 'rightPinActive';
			this.settings[key] = !this.settings[key];
			this.updatePinIcons();
			await this.saveSettings();
		});

		this.registerSidebarToggleHover();
	}

	// Hovering the left or right sidebar toggle icon expands that sidebar after the
	// configured delay, like the other expand ways. It is a real expansion: it stays
	// when the pointer leaves, until a click in the note area collapses it again.
	registerSidebarToggleHover() {
		const containerEl = this.app.workspace.containerEl;
		const toggleOf = (target: EventTarget | null): HTMLElement | null => {
			if (!(target instanceof Element)) return null;
			return target.closest<HTMLElement>('.sidebar-toggle-button:not(.view-action)');
		};

		this.registerDomEvent(containerEl, 'mouseover', (evt: MouseEvent) => {
			const toggle = toggleOf(evt.target);
			if (!toggle) {
				this.cancelToggleHover();
				return;
			}
			if (this.hoverToggle === toggle) {
				return; // moved inside the same icon
			}
			if (evt.relatedTarget instanceof Node && toggle.contains(evt.relatedTarget)) {
				return;
			}
			this.cancelToggleHover();
			if (!this.settings.expandSidebar_onHoverSidebarIcon || evt.buttons !== 0) {
				return;
			}
			const split = this.toggleSplit(toggle);
			if (!split || !split.collapsed) {
				return; // not a sidebar toggle, or that sidebar is already expanded
			}
			this.hoverToggle = toggle;
			this.hoverToggleTimer = window.setTimeout(() => {
				this.hoverToggleTimer = null;
				const hovered = this.hoverToggle;
				this.hoverToggle = null;
				if (!hovered || !this.settings.expandSidebar_onHoverSidebarIcon) {
					return;
				}
				const sideSplit = this.toggleSplit(hovered);
				if (hovered.isConnected && sideSplit && sideSplit.collapsed) {
					sideSplit.expand();
				}
			}, Math.max(0, Number(this.settings.hoverSidebarIconDelay) || 0));
		}, true);

		this.registerDomEvent(containerEl, 'mouseout', (evt: MouseEvent) => {
			const toggle = toggleOf(evt.target);
			if (!toggle) return;
			if (evt.relatedTarget instanceof Node && toggle.contains(evt.relatedTarget)) {
				return; // still inside the same icon
			}
			if (this.hoverToggle === toggle) {
				this.cancelToggleHover();
			}
		}, true);

		for (const type of ['mousedown', 'pointerdown'] as const) {
			this.registerDomEvent(containerEl, type, () => this.cancelToggleHover(), true);
		}
	}

	toggleSplit(toggle: HTMLElement): WorkspaceSidedock | null {
		if (toggle.classList.contains('mod-left')) return this.leftSplit ?? null;
		if (toggle.classList.contains('mod-right')) return this.rightSplit ?? null;
		return null;
	}

	cancelToggleHover() {
		if (this.hoverToggleTimer !== null) {
			window.clearTimeout(this.hoverToggleTimer);
			this.hoverToggleTimer = null;
		}
		this.hoverToggle = null;
	}

	/**
	 * Builds the "a click landed in an edge zone, expand that sidebar" decision that the click
	 * handler runs before its collapse logic.
	 *
	 * A "click" also fires when a text-selection drag is released, and the click event itself carries
	 * no hint of whether it was a drag — the press point is the only honest signal. That point is
	 * therefore owned by this closure instead of the plugin instance: the press listener below writes
	 * it, each call of the returned decision reads and consumes it.
	 */
	createEdgeClickHandler(): (evt: MouseEvent) => boolean {
		let pressPoint: { x: number; y: number } | null = null;

		// Capture phase: fires even if the editor stops propagation of the press.
		this.registerDomEvent(this.app.workspace.containerEl, 'mousedown', (evt: MouseEvent) => {
			pressPoint = evt.button === 0 ? { x: evt.clientX, y: evt.clientY } : null;
		}, true);

		/**
		 * Expands the sidebar whose edge zone the click landed in, but only while it is collapsed and
		 * only when the click really was a click: releasing a text-selection drag near the edge must
		 * not open a sidebar. Returns true when the click was consumed (the sidebar was just expanded)
		 * so the caller skips its collapse logic; otherwise the caller's collapse logic runs unchanged.
		 */
		return (evt: MouseEvent): boolean => {
			const press = pressPoint;
			pressPoint = null;

			const settings = this.settings;
			if (!settings.expandSidebar_onClickLeftEdge && !settings.expandSidebar_onClickRightEdge) {
				return false;
			}
			if (!(evt.target instanceof HTMLElement) || !this.rootSplitEl.contains(evt.target)) {
				return false;
			}
			// The view header has its own click handling (e.g. expanding via the note title).
			if (evt.target.closest(".view-header") !== null) {
				return false;
			}
			// Excalidraw drawings: edge clicks must not expand the sidebar (optional).
			if (settings.ignoreEdgeClickInExcalidraw && this.isExcalidrawPage(evt.target)) {
				return false;
			}
			// Judged by the travel of this very gesture, not by the current selection state: a
			// selection that is still highlighted from earlier must not block later edge clicks.
			// evt.detail === 0 is a keyboard-activated click, which has no press to compare with.
			if (press !== null && evt.detail > 0
				&& Math.hypot(evt.clientX - press.x, evt.clientY - press.y) > DRAG_MOVE_THRESHOLD_PX) {
				return false;
			}
			// shift-click extends a selection instead of clicking.
			if (evt.shiftKey) {
				return false;
			}

			const rootRect = this.rootSplitEl.getBoundingClientRect();
			const distanceFromLeftEdge = evt.clientX - rootRect.left;
			const distanceFromRightEdge = rootRect.right - evt.clientX;

			if (settings.expandSidebar_onClickLeftEdge
				&& distanceFromLeftEdge >= 0 && distanceFromLeftEdge <= settings.leftEdgeClickDistance) {
				// Already expanded: fall through to the caller's collapse logic.
				if (!this.leftSplit.collapsed) return false;
				this.leftSplit.expand();
				return true;
			}
			if (settings.expandSidebar_onClickRightEdge
				&& distanceFromRightEdge >= 0 && distanceFromRightEdge <= settings.rightEdgeClickDistance) {
				// Already expanded: fall through to the caller's collapse logic.
				if (!this.rightSplit.collapsed) return false;
				this.rightSplit.expand();
				return true;
			}
			return false;
		};
	}

	// Whether a click inside the editor area belongs to an Excalidraw drawing: the
	// Excalidraw view, a .excalidraw file, or a note with the "excalidraw-plugin"
	// frontmatter key / the "excalidraw" tag.
	isExcalidrawPage(target: HTMLElement): boolean {
		if (target.closest('.workspace-leaf-content[data-type="excalidraw"]') !== null) {
			return true;
		}
		const file = this.fileOfClick(target);
		if (!file) return false;
		if (file.extension === 'excalidraw') return true;
		const cache = this.app.metadataCache.getFileCache(file);
		if (!cache) return false;
		const frontmatter = cache.frontmatter as Record<string, unknown> | undefined;
		if (frontmatter) {
			if (frontmatter['excalidraw-plugin']) return true;
			const rawTags = frontmatter.tags ?? frontmatter.tag;
			const tags: unknown[] = Array.isArray(rawTags)
				? rawTags
				: typeof rawTags === 'string' ? rawTags.split(/[,\s]+/) : [];
			if (tags.some(tag => this.isExcalidrawTag(String(tag)))) return true;
		}
		return Array.isArray(cache.tags) && cache.tags.some(tag => this.isExcalidrawTag(tag.tag));
	}

	isExcalidrawTag(tag: string): boolean {
		return tag.replace(/^#/, '').toLowerCase() === 'excalidraw';
	}

	// The file of the leaf the click landed in (falls back to the active file).
	fileOfClick(target: HTMLElement): TFile | null {
		const leafContent = target.closest('.workspace-leaf-content');
		let found: TFile | null = null;
		if (leafContent) {
			this.app.workspace.iterateAllLeaves((leaf) => {
				if (found) return;
				const view = leaf.view as unknown as { containerEl?: HTMLElement; file?: TFile };
				if (view.containerEl === leafContent && view.file) found = view.file;
			});
		}
		return found ?? this.app.workspace.getActiveFile();
	}

	// Feature: pane locking

	togglePins() {
		if (!this.settings.lockSidebar) {
			this.removePins();
			return;
		}
		if (document.getElementsByClassName("auto-hide-button").length == 0) {
			this.addPins();
		}
	}

	addPins() {
		// tabHeaderContainers[0]=left, [2]=right. need more robust way to get these
		const tabHeaderContainers = document.getElementsByClassName("workspace-tab-header-container");

		this.leftPinButton = new ButtonComponent(tabHeaderContainers[0] as HTMLElement)
			.setIcon(this.settings.leftPinActive ? "oah-filled-pin" : "oah-pin")
			.setClass("auto-hide-button")
			.onClick(async () => {
				this.settings.leftPinActive = !this.settings.leftPinActive;
				await this.saveSettings();
				this.updatePinIcons();
			});

		this.rightPinButton = new ButtonComponent(tabHeaderContainers[2] as HTMLElement)
			.setIcon(this.settings.rightPinActive ? "oah-filled-pin" : "oah-pin")
			.setClass("auto-hide-button")
			.onClick(async () => {
				this.settings.rightPinActive = !this.settings.rightPinActive;
				await this.saveSettings();
				this.updatePinIcons();
			});
	}

	// The buttons can sit in tab header containers outside their sidebar's own
	// container (e.g. when a sidebar has several tab groups), so update the stored
	// buttons instead of looking them up inside the sidebar element.
	updatePinIcons() {
		this.leftPinButton?.setIcon(this.settings.leftPinActive ? "oah-filled-pin" : "oah-pin");
		this.rightPinButton?.setIcon(this.settings.rightPinActive ? "oah-filled-pin" : "oah-pin");
	}

	removePins() {
		const pins = document.getElementsByClassName("auto-hide-button");
		while (pins.length) {
			if (pins.item(0) != null) {
				pins[0].remove();
			}
		}
		this.leftPinButton = null;
		this.rightPinButton = null;
	}
}

class AutoHideSettingTab extends PluginSettingTab {
	plugin: AutoHidePlugin;

	constructor(app: App, plugin: AutoHidePlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		const t = STRINGS[detectLanguage()];

		containerEl.empty();

		containerEl.createEl('h2', { text: t.settingsHeading });

		new Setting(containerEl)
			.setName(t.expandOnRibbonName)
			.setDesc(t.expandOnRibbonDesc)
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.expandSidebar_onClickRibbon)
				.onChange(async (value) => {
					this.plugin.settings.expandSidebar_onClickRibbon = value;
					await this.plugin.saveSettings();
				}));
		new Setting(containerEl)
			.setName(t.expandOnNoteTitleName)
			.setDesc(t.expandOnNoteTitleDesc)
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.expandSidebar_onClickNoteTitle)
				.onChange(async (value) => {
					this.plugin.settings.expandSidebar_onClickNoteTitle = value;
					await this.plugin.saveSettings();
				}));
		new Setting(containerEl)
			.setName(t.expandOnHoverToggleName)
			.setDesc(t.expandOnHoverToggleDesc)
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.expandSidebar_onHoverSidebarIcon)
				.onChange(async (value) => {
					this.plugin.settings.expandSidebar_onHoverSidebarIcon = value;
					if (!value) {
						this.plugin.cancelToggleHover();
					}
					await this.plugin.saveSettings();
				}));
		new Setting(containerEl)
			.setName(t.hoverToggleDelayName)
			.setDesc(t.hoverToggleDelayDesc)
			.addText(text => {
				text.inputEl.type = 'number';
				text.setValue(String(this.plugin.settings.hoverSidebarIconDelay))
					.onChange(async (value) => {
						const delay = Number(value);
						if (!Number.isFinite(delay) || delay < 0) {
							return;
						}
						this.plugin.settings.hoverSidebarIconDelay = delay;
						await this.plugin.saveSettings();
					});
			});
		new Setting(containerEl)
			.setName(t.expandOnLeftEdgeName)
			.setDesc(t.expandOnLeftEdgeDesc)
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.expandSidebar_onClickLeftEdge)
				.onChange(async (value) => {
					this.plugin.settings.expandSidebar_onClickLeftEdge = value;
					await this.plugin.saveSettings();
				}));
		new Setting(containerEl)
			.setName(t.leftEdgeDistanceName)
			.setDesc(t.leftEdgeDistanceDesc)
			.addText(text => {
				text.inputEl.type = 'number';
				text.setValue(String(this.plugin.settings.leftEdgeClickDistance))
					.onChange(async (value) => {
						const distance = Number(value);
						if (!Number.isFinite(distance) || distance < 0) {
							return;
						}
						this.plugin.settings.leftEdgeClickDistance = distance;
						await this.plugin.saveSettings();
					});
			});
		new Setting(containerEl)
			.setName(t.expandOnRightEdgeName)
			.setDesc(t.expandOnRightEdgeDesc)
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.expandSidebar_onClickRightEdge)
				.onChange(async (value) => {
					this.plugin.settings.expandSidebar_onClickRightEdge = value;
					await this.plugin.saveSettings();
				}));
		new Setting(containerEl)
			.setName(t.rightEdgeDistanceName)
			.setDesc(t.rightEdgeDistanceDesc)
			.addText(text => {
				text.inputEl.type = 'number';
				text.setValue(String(this.plugin.settings.rightEdgeClickDistance))
					.onChange(async (value) => {
						const distance = Number(value);
						if (!Number.isFinite(distance) || distance < 0) {
							return;
						}
						this.plugin.settings.rightEdgeClickDistance = distance;
						await this.plugin.saveSettings();
					});
			});
		new Setting(containerEl)
			.setName(t.ignoreEdgeInExcalidrawName)
			.setDesc(t.ignoreEdgeInExcalidrawDesc)
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.ignoreEdgeClickInExcalidraw)
				.onChange(async (value) => {
					this.plugin.settings.ignoreEdgeClickInExcalidraw = value;
					await this.plugin.saveSettings();
				}));
		containerEl.createEl('h4', { text: t.experimentalHeading });
		new Setting(containerEl)
			.setName(t.lockSidebarName)
			.setDesc(t.lockSidebarDesc)
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.lockSidebar)
				.onChange(async (value) => {
					this.plugin.settings.lockSidebar = value;
					await this.plugin.saveSettings();
					this.plugin.togglePins();
				}));
		new Setting(containerEl)
			.setName(t.lockDoubleClickName)
			.setDesc(t.lockDoubleClickDesc)
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.lockSidebar_onDoubleClick)
				.onChange(async (value) => {
					this.plugin.settings.lockSidebar_onDoubleClick = value;
					await this.plugin.saveSettings();
				}));
	}
}
