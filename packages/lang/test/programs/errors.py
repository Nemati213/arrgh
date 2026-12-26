def risky(n):
    try:
        if n == 0: return "вернул"
        if n == 1: raise ValueError("плохо")
        if n == 2: return [1][5]
        if n == 3: return 1 // 0
        if n == 4: raise RuntimeError
        print("обычно", n)
    except ValueError as e:
        print("ValueError", e)
        return "ve"
    except (IndexError, ZeroDivisionError):
        print("индекс или ноль")
    else:
        print("else")
    finally:
        print("finally", n)
    return "низ"


def deep(n):
    if n == 0:
        raise ValueError("дно")
    deep(n - 1)


def loop():
    for i in range(5):
        try:
            if i == 1: continue
            if i == 3: break
            print("тело", i)
        finally:
            print("уборка", i)
    return i


def swap():
    try:
        return 1
    finally:
        return 2


def again():
    try:
        try:
            raise IndexError("раз")
        except IndexError:
            print("ловлю")
            raise
        finally:
            print("внутри")
    except LookupError as e:
        print("снаружи", e)


def main(a):
    for n in range(4): print(risky(n))
    print(risky(9))
    try:
        risky(4)
    except RuntimeError:
        print("пролетело")
    try:
        deep(5)
    except Exception as e:
        print(e)
    print(loop(), swap())
    again()
    try:
        assert len(a) > 100, "мало"
    except AssertionError as e:
        print("assert", e)
    try:
        print(later)
        later = 1
    except UnboundLocalError:
        print("рано")
    try:
        deep(5000)
    except RecursionError:
        print("глубоко")
    for bad in ["1 + []", 0]:
        try:
            print(bad + 1)
        except TypeError:
            print("тип")
    while True:
        try:
            raise ValueError
        except:
            break
    e = 5
    print(e)
