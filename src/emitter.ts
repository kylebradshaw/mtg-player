interface Listener<T> {
    readonly fn: unknown;
    readonly call: (self: T, event: object) => void;
    readonly once: boolean;
}

export class Emitter<M extends { [K in keyof M]: object }, T> {
    private readonly self: T;
    private readonly listeners = new Map<keyof M, Listener<T>[]>();

    constructor(self: T) {
        this.self = self;
    }

    on<K extends keyof M>(name: K, fn: (this: T, event: M[K] & { readonly type: K }) => void, once = false): void {
        const call = (self: T, event: object): void => {
            fn.call(self, event as M[K] & { readonly type: K });
        };
        this.listeners.set(name, [...this.list(name), { fn, call, once }]);
    }

    off(name?: keyof M, fn?: unknown): void {
        if (name === undefined) {
            this.listeners.clear();
            return;
        }
        this.listeners.set(name, fn === undefined ? [] : this.list(name).filter((listener) => listener.fn !== fn));
    }

    trigger<K extends keyof M>(name: K, data: M[K]): void {
        const current = this.list(name);
        this.listeners.set(name, current.filter((listener) => !listener.once));
        current.forEach((listener) => {
            if (listener.once || this.list(name).includes(listener)) {
                try {
                    listener.call(this.self, { ...data, type: name });
                } catch (error) {
                    console.error(error);
                }
            }
        });
    }

    private list(name: keyof M): Listener<T>[] {
        return this.listeners.get(name) ?? [];
    }
}
