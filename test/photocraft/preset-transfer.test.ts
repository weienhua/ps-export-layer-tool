import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { CepHostBridge } from "../../src/host/cep";
import { PhotocraftHostBridge } from "../../src/host/photocraft";

test("CEP exports and reimports PhotoCraft JSON without losing names, paths or axis settings", async () => {
  const original = (globalThis as any).window;
  const path = "C:\\用户\\O'Brien\\预设.json";
  let content = "";
  let cancelled = false;
  const data = [{id:"one",name:"数字",items:[{text:"0\n'",name:"零",unifyWidth:false,unifyHeight:true}],alignModeX:"ink",alignModeY:"layout"}];
  const host = {
    selectPresetFile: () => cancelled ? "__CANCEL__" : JSON.stringify({path}),
    writeFile: (file: string, text: string) => { assert.equal(file,path); content=text; return "__OK__"; },
    readFile: (file: string) => { assert.equal(file,path); return content; },
  };
  (globalThis as any).window = {
    setTimeout, clearTimeout,
    CSInterface: class { evalScript(script: string, callback: Function) { callback(vm.runInNewContext(script, {$:{HostScript:host}})); } },
    __PHOTOCRAFT_HOST__: {
      exportPresets: async (text: string) => { content=text; return {success:true,data:{path}}; },
      importPresets: async () => ({success:true,data:{presets:JSON.parse(content),mode:"merge"}}),
    },
  };
  try {
    const cep = new CepHostBridge();
    const craft = new PhotocraftHostBridge();
    assert.equal((await craft.exportPresets(JSON.stringify(data))).success,true);
    assert.deepEqual((await cep.importPresets()).data?.presets,data);
    assert.equal((await cep.exportPresets(JSON.stringify(data))).success,true);
    assert.deepEqual((await craft.importPresets()).data?.presets,data);
    content = "not json";
    assert.equal((await cep.importPresets()).success,false);
    cancelled=true;
    assert.equal((await cep.importPresets()).error,"用户取消");
    assert.equal((await cep.exportPresets("[]")).error,"用户取消");
  } finally { (globalThis as any).window = original; }
});

test("shared preset importer merges by name, rejects malformed items and reports disk failures", async () => {
  const original = (globalThis as any).window;
  const originalStorage = (globalThis as any).localStorage;
  let incoming: any[] = [{id:"other",name:"数字",items:[{text:"9",unifyWidth:false}]}];
  let diskFailure = false;
  let stored: any[] = [];
  (globalThis as any).localStorage = {setItem() {},getItem(){return null;}};
  (globalThis as any).window = {
    __PHOTOCRAFT_PATHS__: {presetDir:"presets",presetFile:"presets/default.json"},
    __PHOTOCRAFT_HOST__: {
      importPresets: async () => ({success:true,data:{presets:incoming,mode:"merge"}}),
      invoke: async (method: string, args: any[]) => {
        if(method==='writeFile') {
          if(diskFailure) return {success:false,error:"disk full"};
          stored=JSON.parse(args[1]);
        }
        return {success:true};
      },
    },
  };
  try {
    const { useExportPreset } = await import('../../src/composables/useExportPreset');
    const manager = useExportPreset();
    manager.presets.value = [{id:"existing",name:"数字",items:[{text:"0"}]}] as any;
    assert.equal((await manager.importFromCep()).success,true);
    assert.equal(stored.length,1);
    assert.equal(stored[0].id,"existing");
    assert.equal(stored[0].items[0].unifyWidth,false);
    const before=JSON.stringify(manager.presets.value);
    incoming=[{name:"broken",items:[null]}];
    assert.equal((await manager.importFromCep()).success,false);
    assert.equal(JSON.stringify(manager.presets.value),before);
    incoming=[]; diskFailure=true;
    assert.match((await manager.importFromCep()).error || '',/disk full/);
  } finally {
    (globalThis as any).window=original;
    (globalThis as any).localStorage=originalStorage;
  }
});
