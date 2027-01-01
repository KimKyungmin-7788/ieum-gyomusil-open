// 급식 불러오기와 메뉴 정리 (아침교실과 같은 규칙)

export type Dish = { name: string; codes: number[] };
export type Meal = { date: string; dishes: Dish[]; kcal: string };

/** NEIS 알레르기 번호 1~19 */
export const ALLERGENS = ['', '난류', '우유', '메밀', '땅콩', '대두', '밀', '고등어', '게', '새우', '돼지고기', '복숭아', '토마토', '아황산류', '호두', '닭고기', '쇠고기', '오징어', '조개류', '잣'];

/** "쇠고기미역국 (5.6.16)" / "배추김치9.13." → 이름과 알레르기 번호 */
export function parseDish(x: string): Dish {
  const am = x.match(/\(?\s*(\d+(?:\.\d+)*)\.?\s*\)?\s*$/);
  const codes = am ? [...new Set(am[1].split('.').map(Number).filter((n) => n >= 1 && n <= 19))] : [];
  const name = x.replace(/\s*\(\d+(\.\d+)*\.?\)/g, '').replace(/\s*\d+(\.\d+)*\.?\s*$/g, '').trim();
  return { name, codes };
}

/** from부터 to까지(YYYYMMDD) 날마다 점심. 급식이 없는 날은 빠져 있다 */
export async function fetchMeals(office: string, school: string, from: string, to: string): Promise<Meal[]> {
  const res = await fetch(`/api/meal?office=${office}&school=${school}&date=${from}&to=${to}`);
  if (!res.ok) throw new Error('meal_unavailable');
  const { meals } = (await res.json()) as { meals: { date: string; dishes: string[]; kcal: string }[] };
  return meals.map((m) => ({ date: m.date, dishes: m.dishes.map(parseDish).filter((d) => d.name), kcal: m.kcal }));
}
