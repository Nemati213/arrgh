def merge_sort(a):
    def merge(lo, mid, hi):
        nonlocal moves
        left, right = a[lo:mid], a[mid:hi]
        while left and right:
            a[lo] = left.pop(0) if left[0] <= right[0] else right.pop(0)
            lo += 1
            moves += 1
        a[lo:hi] = left + right

    def sort(lo, hi):
        if hi - lo < 2:
            return
        mid = (lo + hi) // 2
        sort(lo, mid)
        sort(mid, hi)
        merge(lo, mid, hi)

    moves = 0
    sort(0, len(a))
