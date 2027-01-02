import { keeper } from '@slice/lang';

// Коды щита для ботов, обычный Python, как у игрока. Работают, только когда щит включён правилами.
// foes: чужие головы рядом, у каждой (число, моя ближайшая клетка, клетка прямо по её курсу или -1, сколько до меня точек).
// Каждый обманывается по-своему, замеры в docs/balance.md.

/** Закрывает то место, к которому ближе всего самая близкая голова. Прямой рывок часто его опережает. */
const near = keeper(`def near(a, foes):
    best, at = 9999, 1
    for head, near, aim, dist in foes:
        if dist < best:
            best, at = dist, near
    return at`);

/** Закрывает то место, куда самая близкая голова смотрит. Повернул в последний миг, и щит не там. */
const aim = keeper(`def aim(a, foes):
    best, at = 9999, 1
    for head, near, aim, dist in foes:
        if dist < best:
            best, at = dist, near
            if aim > 0:
                at = aim
    return at`);

/** То же, но пока голова летит, тело уползает вперёд, поэтому берёт клетку ближе к хвосту. */
const lead = keeper(`def lead(a, foes):
    best, at = 9999, 1
    for head, near, aim, dist in foes:
        if dist < best:
            best, at = dist, near
            if aim > 0:
                at = aim + dist // 30
    return at`);

export const KEEPERS = { near, aim, lead };
export type KeeperName = keyof typeof KEEPERS;
