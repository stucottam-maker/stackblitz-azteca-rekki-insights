import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=(path)=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const css=read('app/ui-system.css');
const global=read('app/globals.css');
const dashboard=read('app/metro-dashboard.css');
const sidebar=read('app/components/Sidebar.tsx');
test('phone-only home overrides match the existing mobile dashboard breakpoint',()=>{
 assert.match(dashboard,/@media\(max-width:640px\)\{\.metro-desktop-dashboard\{display:none\}\.metro-mobile-dashboard\{display:block\}/);
 assert.match(css,/Kommee phone home:[\s\S]*?@media \(max-width: 640px\)[\s\S]*?\.kommee-mobile-home-shell/);
 assert.match(css,/Override legacy phone shell styles only\. \*\/\s*@media \(max-width: 640px\)/);
 assert.match(global,/Kommee phone home uses its own header and bottom navigation\. \*\/\s*@media \(max-width: 640px\)/);
});
test('More is a phone control, with a fixed scrollable menu; tablet uses full navigation',()=>{
 assert.match(css,/@media \(min-width: 641px\) \{\s*body \.app-shell-root \.chef-sidebar \.sidebar-nav \.mobile-bottom-more,\s*body \.app-shell-root \.chef-sidebar \.mobile-header-more \{\s*display: none !important;/);
 assert.match(css,/\.mobile-more-menu \{\s*position: fixed !important;[\s\S]*?overflow-y: auto !important;/);
 assert.match(sidebar,/aria-expanded=\{mobileMoreOpen\} aria-controls="mobile-more-menu"/);
 assert.match(sidebar,/mobileMoreOpen && \(\s*<div className="mobile-more-menu" id="mobile-more-menu">/);
});
test('both existing sidebar brand links target the authenticated dashboard',()=>{
 assert.equal([...sidebar.matchAll(/href="\/\?app=1"[^>]*aria-label="Kommee dashboard"/g)].length,2);
});
