from typing import List


def insertion_sort(collection: List[int]) -> List[int]:
    for index in range(1, len(collection)):
        key: int = collection[index]
        j = index - 1
        while j >= 0 and key < collection[j]:
            collection[j + 1] = collection[j]
            j -= 1
        collection[j + 1] = key
    return collection


if __name__ == "__main__":
    import doctest

    doctest.testmod()
    user_input = input("Enter numbers separated by a comma:\n").strip()
    unsorted = [int(item) for item in user_input.split(",")]
    print(f"{insertion_sort(unsorted)}")
    print(*insertion_sort(unsorted), sep=",")
