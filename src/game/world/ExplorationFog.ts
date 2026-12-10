import type Phaser from 'phaser';
import type { ZoneDefinition } from '../model/types';

/** Presentation only: keep the saved32px discovery cells and their reveal radius.
 * A4px feather in the adjacent hidden cells removes the hard checkerboard edge.
 * Only boundary cells subdivide; distant fog stays one quad per cell. */
export function paintExplorationFog(graphics: Phaser.GameObjects.Graphics, zone: ZoneDefinition,
  discovered: ReadonlySet<string>): void {
  const opacity = zone.id === 'town' ? .42 : zone.id === 'forest' || zone.id === 'ruins' ? .64 : .68;
  graphics.clear();
  const columns = zone.width / 32, rows = zone.height / 32;
  for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
    if (discovered.has(`${col},${row}`)) continue;
    const neighbours: {x:number;y:number}[] = [];
    for (let dy=-1;dy<=1;dy++) for (let dx=-1;dx<=1;dx++) {
      if ((dx || dy) && discovered.has(`${col+dx},${row+dy}`)) neighbours.push({x:dx*32,y:dy*32});
    }
    if (!neighbours.length) {
      graphics.fillStyle(0x0b1719,opacity).fillRect(col*32,row*32,32,32); continue;
    }
    for (let y=0;y<32;y+=4) for (let x=0;x<32;x+=4) {
      let nearest=32;
      for (const cell of neighbours) {
        const dx=Math.max(cell.x-x-2,0,x+2-cell.x-32);
        const dy=Math.max(cell.y-y-2,0,y+2-cell.y-32);
        nearest=Math.min(nearest,Math.hypot(dx,dy));
      }
      const alpha=opacity*(.18+.82*Math.min(1,nearest/24));
      graphics.fillStyle(0x0b1719,alpha).fillRect(col*32+x,row*32+y,4,4);
    }
  }
}
