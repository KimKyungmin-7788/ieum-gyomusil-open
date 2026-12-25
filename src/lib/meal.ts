// 급식 불러오기와 메뉴 정리 (아침교실과 같은 규칙)

export type Dish = { name: string; codes: number[] };
export type Meal = { dishes: Dish[]; kcal: string };

/** NEIS 알레르기 번호 1~19 */
export const ALLERGENS = ['', '난류', '우유', '메밀', '땅콩', '대두', '밀', '고등어', '게', '새우', '돼지고기', '복숭아', '토마토', '아황산류', '호두', '닭고기', '쇠고기', '오징어', '조개류', '잣'];

/** "쇠고기미역국 (5.6.16)" / "배추김치9.13." → 이름과 알레르기 번호 */
export function parseDish(x: string): Dish {
  const am = x.match(/\(?\s*(\d+(?:\.\d+)*)\.?\s*\)?\s*$/);
  const codes = am ? [...new Set(am[1].split('.').map(Number).filter((n) => n >= 1 && n <= 19))] : [];
  const name = x.replace(/\s*\(\d+(\.\d+)*\.?\)/g, '').replace(/\s*\d+(\.\d+)*\.?\s*$/g, '').trim();
  return { name, codes };
}

/** 그날 점심. 급식이 없는 날은 null */
export async function fetchMeal(office: string, school: string, date: string): Promise<Meal | null> {
  const res = await fetch(`/api/meal?office=${office}&school=${school}&date=${date}`);
  if (!res.ok) throw new Error('meal_unavailable');
  const data = (await res.json()) as { meal: { dishes: string[]; kcal: string } | null };
  if (!data.meal) return null;
  return { dishes: data.meal.dishes.map(parseDish).filter((d) => d.name), kcal: data.meal.kcal };
}
