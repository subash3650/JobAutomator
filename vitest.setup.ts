function makeFileList(files: File[]): FileList {
  const list: Record<string, unknown> = { length: files.length, item: (i: number) => files[i] ?? null };
  for (let i = 0; i < files.length; i++) list[i] = files[i];
  return list as unknown as FileList;
}

class DataTransferShimItemList {
  private items: File[] = [];
  get length(): number {
    return this.items.length;
  }
  add(file: File): void {
    this.items.push(file);
  }
  clear(): void {
    this.items.length = 0;
  }
  item(i: number): File | null {
    return this.items[i] ?? null;
  }
}

class DataTransferShim {
  items = new DataTransferShimItemList();
  get files(): FileList {
    const items: File[] = [];
    for (let i = 0; i < this.items.length; i++) {
      const f = this.items.item(i);
      if (f) items.push(f);
    }
    return makeFileList(items);
  }
}

if (typeof DataTransfer === 'undefined') {
  (globalThis as Record<string, unknown>).DataTransfer = DataTransferShim;
}
