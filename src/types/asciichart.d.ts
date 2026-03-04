declare module "asciichart" {
	interface PlotOptions {
		height?: number;
		offset?: number;
		padding?: string;
		colors?: string[];
		format?: (x: number) => string;
		min?: number;
		max?: number;
	}

	interface Asciichart {
		black: string;
		red: string;
		green: string;
		yellow: string;
		blue: string;
		magenta: string;
		cyan: string;
		lightgray: string;
		darkgray: string;
		lightred: string;
		lightgreen: string;
		lightyellow: string;
		lightblue: string;
		lightmagenta: string;
		lightcyan: string;
		white: string;
		reset: string;
		plot(series: number[] | number[][], options?: PlotOptions): string;
	}

	const asciichart: Asciichart;
	export default asciichart;
}
