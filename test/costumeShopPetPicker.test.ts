import test from "node:test";
import assert from "node:assert/strict";
import { costumeDisplayPets, costumePetLevel, costumePetName, costumePetRarity, type CostumeDisplayPet } from "../client/src/lib/costumeShopPets";

const pet=(id:string,rarity:number,petLevel:number,name:string,more:Partial<CostumeDisplayPet>={}):CostumeDisplayPet=>({
  inventoryId:id,rarity,petLevel,name,type:"pet",isHatched:true,...more,
});
const inventory=[
  pet("b",3,19,"Pet B"),
  pet("z",5,10,"Zelda"),
  pet("a",5,10,"Species",{petNickname:"Abby"}),
  pet("lv",5,30,"Zuri"),
  pet("egg",5,99,"Egg",{isHatched:false}),
  pet("listed",5,99,"Listed",{isListed:true}),
  pet("mini",5,99,"Mini",{type:"mini_pet"}),
  pet("special",2,15,"Pet C",{starRarity:4}),
];

test("costume picker shows only eligible hatched pets in descending rarity and level, then visible name",()=>{
  const snapshot=JSON.stringify(inventory);
  assert.deepEqual(costumeDisplayPets(inventory).map(p=>p.inventoryId),["lv","a","z","special","b"]);
  assert.equal(JSON.stringify(inventory),snapshot,"filtering and sorting must not mutate the shared bag cache");
  assert.equal(costumePetRarity(inventory[7]),4);
  assert.equal(costumePetName(inventory[2]),"Abby");
  assert.equal(costumePetLevel(inventory[3]),30);
});

test("name, species, level, and rarity filters compose without revealing eggs or listed pets",()=>{
  assert.deepEqual(costumeDisplayPets(inventory," Abby ",5).map(p=>p.inventoryId),["a"]);
  assert.deepEqual(costumeDisplayPets(inventory,"species").map(p=>p.inventoryId),["a"]);
  assert.deepEqual(costumeDisplayPets(inventory,"level 10",5).map(p=>p.inventoryId),["a","z"]);
  assert.deepEqual(costumeDisplayPets(inventory,"",4).map(p=>p.inventoryId),["special"]);
  assert.deepEqual(costumeDisplayPets(inventory,"egg"),[]);
  assert.deepEqual(costumeDisplayPets(inventory,"listed"),[]);
});
