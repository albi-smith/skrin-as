import { describe, expect, it } from 'vitest';
import { back, backKeeping, current, forward, navigate, open, openOne, replace, type Entry } from './history';

const home: Entry<string>[] = [{ view: 'home', returnFocus: null }];

describe('view history', () => {
  it('goes back to the grid a title was opened from, with the card to refocus', () => {
    let stack = open(home, 'grid', 'rail:Movies:see-all');
    stack = open(stack, 'detail', 'grid:7');
    stack = back(stack);
    expect(current(stack)).toBe('grid');
    expect(stack[stack.length - 1].returnFocus).toBe('grid:7');
    stack = back(stack);
    expect(current(stack)).toBe('home');
    expect(stack[0].returnFocus).toBe('rail:Movies:see-all');
  });

  it('comes back from the player to the page Play was pressed on', () => {
    let stack = open(home, 'detail', 'rail:TV shows:3');
    stack = open(stack, 'player', 'detail-play');
    stack = replace(stack, 'player next episode');
    stack = back(stack);
    expect(current(stack)).toBe('detail');
    expect(stack[stack.length - 1].returnFocus).toBe('detail-play');
  });

  it('never puts a player on a player: another film takes its place', () => {
    const player = (v: string) => v.startsWith('player');
    let stack = openOne(home, 'player a', 'hero-play', player, 40);
    stack = openOne(stack, 'player b', null, player);
    expect(stack.map((e) => e.view)).toEqual(['home', 'player b']);
    stack = back(stack);
    // Where the first was started from is still where Back lands.
    expect(stack).toEqual([{ view: 'home', returnFocus: 'hero-play', scrollTop: 40 }]);
    expect(openOne(openOne(home, 'detail', 'a', player), 'detail', 'b', player)).toHaveLength(3);
  });

  it('starts again from Home for a top-bar destination', () => {
    const deep = open(open(home, 'grid', 'a'), 'detail', 'b');
    expect(navigate('home', 'search', false).map((e) => e.view)).toEqual(['home', 'search']);
    expect(navigate('home', 'home', true).map((e) => e.view)).toEqual(['home']);
    expect(back(navigate('home', 'settings', false)).map((e) => e.view)).toEqual(['home']);
    expect(deep).toHaveLength(3);
  });

  it('stays on Home when there is nowhere further back', () => {
    expect(back(home)).toBe(home);
  });

  it('Forward opens again what Back left, but never the player', () => {
    const keep = (v: string) => v !== 'player';
    let stack = open(open(home, 'grid', 'a'), 'detail', 'b');
    let moved = backKeeping(stack, [], keep);
    expect(current(moved.stack)).toBe('grid');
    moved = forward(moved.stack, moved.ahead, 'grid:3');
    expect(moved.stack.map((e) => e.view)).toEqual(['home', 'grid', 'detail']);
    expect(moved.stack[1].returnFocus).toBe('grid:3');
    expect(moved.ahead).toEqual([]);
    expect(forward(moved.stack, moved.ahead, null).stack).toBe(moved.stack);

    stack = open(moved.stack, 'player', 'detail-play');
    moved = backKeeping(stack, [{ view: 'x', returnFocus: null }], keep);
    expect(current(moved.stack)).toBe('detail');
    expect(moved.ahead).toEqual([]);
    expect(backKeeping(home, [], keep).stack).toBe(home);
  });
});
