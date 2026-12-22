/** Stable link between an annotation object and an instruction. Numbers are derived from order, never stored. */
export interface Instruction {
  id: string;
  /** sid of the linked canvas object; undefined = text-only instruction */
  objectId?: string;
  text: string;
  /** checked off: kept in the list, but left out of numbering, the prompt and exported images */
  done?: boolean;
  /** what kind of ask this is; shown as a [label] before the text in the prompt */
  intent?: Intent;
}

export type Intent = 'change' | 'bug' | 'keep' | 'ask';

export type Tool =
  | 'select'
  | 'crop'
  | 'rect'
  | 'ellipse'
  | 'arrow'
  | 'line'
  | 'pen'
  | 'text'
  | 'highlight'
  | 'redact'
  | 'mosaic'
  | 'blur'
  | 'measure'
  | 'eyedropper';

export interface Style {
  color: string;
  strokeWidth: number;
  numbered: boolean;
}

export type CopyMode = 'both' | 'composite' | 'sequence' | 'image' | 'text';

export interface Measurement {
  dx: number;
  dy: number;
  distance: number;
}
