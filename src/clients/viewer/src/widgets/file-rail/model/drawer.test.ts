import { beforeEach, expect, it } from 'vitest';
import { closeRailDrawer, drawer, followActiveTab, toggleDrawer } from './drawer';

const open = () => drawer.getState().open;
beforeEach(() => { closeRailDrawer(); followActiveTab(null, true); });

it('단추가 여닫고, 닫을 것이 있었는지 알려 준다', () => {
  toggleDrawer();
  expect(open()).toBe(true);
  expect(closeRailDrawer()).toBe(true);
  expect(closeRailDrawer()).toBe(false);
});
it('활성 탭이 바뀌면 닫고, 돌아와도 다시 열지 않는다', () => {
  followActiveTab('a', true);
  toggleDrawer();
  followActiveTab('a', true);
  expect(open()).toBe(true);
  followActiveTab('b', true);
  expect(open()).toBe(false);
  followActiveTab('a', true);
  expect(open()).toBe(false);
});
it('탭이 없다가 첫 탭이 열리면 그대로 둔다', () => {
  toggleDrawer();
  followActiveTab('a', true);
  expect(open()).toBe(true);
});
it('레일이 접히면 닫는다', () => {
  followActiveTab('a', true);
  toggleDrawer();
  followActiveTab('a', false);
  expect(open()).toBe(false);
});
