import { describe, it, expect } from 'vitest';
import { sniff, clues } from '../language/clues';

describe('language clues', () => {
  it.each([
    ['#include <bits/stdc++.h>\nusing namespace std;\nint main(){ cout << 1; }', 'cpp'],
    ['#include <stdio.h>\nint main(void){ printf("hi"); }', 'c'],
    ['using System;\nclass P { static void Main() { Console.WriteLine(1); } }', 'csharp'],
    ['import java.util.*;\npublic class Main { public static void main(String[] a) {} }', 'java'],
    ['package main\nimport "fmt"\nfunc main() { fmt.Println(1) }', 'go'],
    ['use std::io;\nfn main() { let mut s = String::new(); }', 'rust'],
    ['def solve():\n    return 1\n', 'python'],
    ['interface P { name: string }\nconst x: number = 1', 'typescript'],
    ['<?php echo 1;', 'php'],
  ])('clues: %s', (src, lang) => { expect(clues(src)).toBe(lang); });

  it.each([
    ['#!/usr/bin/env bash\necho hi', 'shell'],
    ['#!/usr/bin/env python3\nprint(1)', 'python'],
    ['<?xml version="1.0"?><a/>', 'xml'],
    ['<!DOCTYPE html><html></html>', 'html'],
    ['{"a": [1, 2]}', 'json'],
    ['SELECT * FROM t', 'sql'],
    ['# Title\n\ntext', 'markdown'],
  ])('sniff: %s', (src, lang) => { expect(sniff(src)).toBe(lang); });

  it('says nothing about plain prose', () => {
    expect(sniff('Just some notes.')).toBeNull();
    expect(clues('Just some notes.')).toBeNull();
  });
});
