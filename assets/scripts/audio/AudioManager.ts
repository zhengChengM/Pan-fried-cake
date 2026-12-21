/**
 * 音效管理：clip 放在 assets/resources/audio 下，运行时按路径加载。
 * 加载失败（比如资源被裁剪）只会静音，不影响玩法。
 */

import { AudioClip, AudioSource, Node, resources } from 'cc';

const SFX_PATHS = ['audio/flip', 'audio/win', 'audio/fail', 'audio/tap'];

export class AudioManager {
    private sources: AudioSource[] = [];
    private clips = new Map<string, AudioClip>();
    private cursor = 0;
    private muted = false;

    /** 在场景根节点下挂几个 AudioSource，避免同一时刻只播一个音效 */
    attach(host: Node): void {
        for (let i = 0; i < 3; i++) {
            const node = new Node('Sfx' + i);
            host.addChild(node);
            const source = node.addComponent(AudioSource);
            source.playOnAwake = false;
            this.sources.push(source);
        }
        for (const path of SFX_PATHS) {
            this.loadClip(path);
        }
    }

    play(name: string): void {
        if (this.muted) {
            return;
        }
        const clip = this.clips.get(name);
        if (!clip || this.sources.length === 0) {
            return;
        }
        const source = this.sources[this.cursor % this.sources.length];
        this.cursor += 1;
        source.playOneShot(clip, 1);
    }

    setMuted(muted: boolean): void {
        this.muted = muted;
    }

    private loadClip(path: string): void {
        resources.load(path, AudioClip, (err: Error | null, clip: AudioClip) => {
            if (err || !clip) {
                return;
            }
            this.clips.set(path.substring(path.lastIndexOf('/') + 1), clip);
        });
    }
}
